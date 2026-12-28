"""Full-assessment settings: synthetic PDF allowlist, image switch and workflow fingerprint."""

import hashlib
import json
import os
import re
from dataclasses import dataclass
from pathlib import Path

from dotenv import dotenv_values

from app.assessments.english_test.config import BACKEND_DIR, DEFAULT_MODEL_VERSION
from app.assessments.shared.rubrics import (
    agent_prompts,
    baseline_prompt,
    load_rubrics,
    shared_prompts,
    summary_prompt,
)


@dataclass(frozen=True)
class AssessmentConfig:
    document_hashes: frozenset[str] = frozenset()
    model_version: str = DEFAULT_MODEL_VERSION


def load_assessment_config() -> AssessmentConfig:
    values = {**dotenv_values(BACKEND_DIR / ".env"), **os.environ}
    hashes = (values.get("ASSESSMENT_PILOT_PDF_SHA256") or "").split()
    if any(not re.fullmatch("[0-9a-f]{64}", value) for value in hashes):
        raise ValueError("ASSESSMENT_PILOT_PDF_SHA256 requires synthetic SHA-256 hashes.")
    return AssessmentConfig(
        frozenset(hashes),
        values.get("ENGLISH_TEST_MODEL_VERSION") or DEFAULT_MODEL_VERSION,
    )


def academic_images_enabled() -> bool:
    values = {**dotenv_values(BACKEND_DIR / ".env"), **os.environ}
    value = (values.get("ASSESSMENT_ACADEMIC_IMAGES") or "false").strip().lower()
    if value not in {"true", "false"}:
        raise ValueError("ASSESSMENT_ACADEMIC_IMAGES must be true or false.")
    return value == "true"


def workflow_fingerprint(
    *,
    judgement_thinking: bool | None = None,
    academic_images: bool | None = None,
    single_agent: bool = False,
) -> str:
    root = Path(__file__).parent
    digest = hashlib.sha256()
    english_prompt = root.parent / "english_test/ielts-academic-v1.md"
    # Only active assets are hashed, so retained or retired files never alter a version.
    prompts = [*agent_prompts().values(), *shared_prompts(), summary_prompt()]
    if academic_images is None:
        academic_images = academic_images_enabled()
    if academic_images:
        prompts.extend(
            root.parent / "academic" / name for name in ("image-extract-v2.md", "image-judge-v1.md")
        )
    if single_agent:
        prompts.append(baseline_prompt())
    # Hash logical contents in the existing order so moving agent assets does
    # not invalidate queued jobs or change the version of saved model inputs.
    resources = [
        (english_prompt.name, english_prompt.read_bytes()),
        *((path.name, path.read_bytes()) for path in sorted(prompts, key=lambda path: path.name)),
        ("rubrics-v1.json", (json.dumps(load_rubrics(), indent=2) + "\n").encode()),
    ]
    for name, contents in resources:
        digest.update(name.encode())
        digest.update(contents)
    if judgement_thinking is None:
        from app.inference.config import load_inference_config

        connection = load_inference_config().connection
        judgement_thinking = bool(connection and connection.judgement_thinking)
    if judgement_thinking:
        digest.update(b"qwen-judgement-thinking-v1:1024:2048:temp0.6:seed0")
    if academic_images:
        digest.update(b"academic-page-images-v1:1536px:1536tokens:crop-fallback:fact-filter-v1")
    if single_agent:
        digest.update(b"single-agent-baseline-v1:one-judgement:2048tokens")
    return digest.hexdigest()
