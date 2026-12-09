"""Explicit academic-only image experiment; never uploads to or mutates the database."""

import argparse
import asyncio
import hashlib
import json
import os
import time
from datetime import UTC, datetime
from pathlib import Path

from pypdfium2 import PdfDocument

from app.assessments.academic.workflow import AcademicImageWorkflow
from app.assessments.flow.config import workflow_fingerprint
from app.assessments.shared.contracts import CourseCriteria
from app.assessments.shared.documents import SourceDocument
from app.inference.client import InferenceClient
from app.inference.config import load_inference_config


def save(path: Path, value) -> None:
    descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(descriptor, "w") as stream:
        stream.write(json.dumps(value, indent=2, ensure_ascii=False) + "\n")


class RecordingClient(InferenceClient):
    def __init__(self, settings):
        super().__init__(settings)
        self.calls = []

    async def generate(self, prompt, **kwargs):
        start = time.monotonic()
        record = {
            "stage": "image_reading" if kwargs.get("image_png") else "judgement",
            "promptSha256": hashlib.sha256(prompt.encode()).hexdigest(),
            "thinkingRequested": kwargs.get("thinking", False),
        }
        try:
            result = await super().generate(prompt, **kwargs)
            record.update(
                data=result.data,
                usage=result.usage,
                model=result.model,
                reasoningUsed=result.reasoning_used,
            )
            return result
        except Exception as error:
            record.update(error=type(error).__name__, code=getattr(error, "code", None))
            raise
        finally:
            record["elapsedSeconds"] = round(time.monotonic() - start, 3)
            self.calls.append(record)


async def run(args) -> None:
    connection = load_inference_config().connection
    if connection is None or connection.provider != "qwen":
        raise ValueError("Configure the private Qwen connection before a live experiment.")
    criteria = CourseCriteria.model_validate_json(args.criteria.read_text())
    documents = {"transcript": [], "application_form": []}
    manifest = []
    for kind, paths in [("transcript", args.transcript), ("application_form", args.form)]:
        for index, path in enumerate(paths or [], 1):
            data = path.read_bytes()
            with PdfDocument(data) as pdf:
                pages = len(pdf)
            identity = f"academic-{kind}-{index}"
            documents[kind].append(SourceDocument(identity, data, pages))
            manifest.append(
                {
                    "documentId": identity,
                    "path": str(path.resolve()),
                    "type": kind,
                    "pages": pages,
                    "sha256": hashlib.sha256(data).hexdigest(),
                }
            )
    args.output.mkdir(mode=0o700, parents=True, exist_ok=False)
    (args.output / ".gitignore").write_text("*\n")
    save(args.output / "source-manifest.json", manifest)
    start = time.monotonic()
    async with RecordingClient(connection) as client:
        await client.check_model()
        result = await AcademicImageWorkflow(client).evaluate(
            documents["transcript"], criteria, documents["application_form"]
        )
    save(args.output / "assessment.json", result.model_dump(by_alias=True, mode="json"))
    save(args.output / "model-responses.json", client.calls)
    save(
        args.output / "provenance.json",
        {
            "createdAt": datetime.now(UTC).isoformat(),
            "model": connection.model,
            "workflowHash": workflow_fingerprint(
                academic_images=True, judgement_thinking=connection.judgement_thinking
            ),
            "criteria": criteria.model_dump(by_alias=True),
            "elapsedSeconds": round(time.monotonic() - start, 3),
            "inputMode": "page-images-v1",
            "databaseWritten": False,
            "calls": len(client.calls),
            "judgementThinking": connection.judgement_thinking,
        },
    )
    print(
        json.dumps(
            {
                "score": result.score,
                "academicRequirement": result.academic_requirement,
                "extractedGrade": result.extracted_grade,
                "output": str(args.output),
            }
        )
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--transcript", type=Path, action="append", required=True)
    parser.add_argument("--form", type=Path, action="append")
    parser.add_argument(
        "--criteria",
        type=Path,
        required=True,
        help="Saved CourseCriteria JSON; no new eligibility policy is invented.",
    )
    parser.add_argument("--output", type=Path, required=True, help="New private results directory.")
    parser.add_argument("--live", action="store_true", help="Explicitly authorise Qwen API calls.")
    args = parser.parse_args()
    if not args.live:
        parser.error("Add --live only when deliberately running the private Qwen endpoint.")
    asyncio.run(run(args))


if __name__ == "__main__":
    main()
