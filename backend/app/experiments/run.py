"""Run assessment workflows over a dataset and save every result privately.

    python -m app.experiments.run --dataset experiments/dev-v1 --output ~/fyp-results/dev-1

Without `--live` this checks the dataset and prints the plan. With it, the private Qwen
endpoint is called. It never reads or writes the application database.
"""

import argparse
import asyncio
import json
import os
import time
from datetime import UTC, datetime
from pathlib import Path

from app.assessments.flow.orchestrator import AssessmentWorkflow
from app.assessments.flow.schemas import FLOW_VERSION
from app.experiments.dataset import Dataset, describe_dataset, load_dataset
from app.experiments.report import write_report
from app.inference.call_log import record_calls, summarise_calls
from app.inference.client import InferenceClient, InferenceError
from app.inference.config import load_inference_config

VARIANTS = {
    "multi-agent": {"academic_images": False},
    "multi-agent-images": {"academic_images": True},
    "single-agent": {"academic_images": False, "single_agent": True},
}
# After one of these, check whether the server itself stopped before saving the run.
ENDPOINT_ERRORS = {
    "INFERENCE_UNAVAILABLE",
    "INFERENCE_AUTH_FAILED",
    "INFERENCE_MODEL_UNAVAILABLE",
    "INFERENCE_TIMEOUT",
}


def save(path: Path, value) -> None:
    """Write privately and completely, so an interrupted run never looks finished."""
    temporary = path.with_suffix(".partial")
    descriptor = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(descriptor, "w") as stream:
        stream.write(json.dumps(value, indent=2, ensure_ascii=False) + "\n")
    temporary.replace(path)


def plan(dataset: Dataset, variants: list[str], repeats: int) -> list[tuple[int, str, str]]:
    """Interleave variants and rotate their order, so slow drift affects them equally."""
    runs = []
    for repeat in range(1, repeats + 1):
        for index, case in enumerate(dataset.cases):
            shift = (repeat + index) % len(variants)
            for variant in variants[shift:] + variants[:shift]:
                runs.append((repeat, case.id, variant))
    return runs


def run_path(output: Path, repeat: int, case: str, variant: str) -> Path:
    return output / "runs" / f"{case}__{variant}__{repeat:02d}.json"


def open_output(output: Path, settings: dict) -> None:
    """Create a private results folder, or resume one made with identical settings."""
    manifest = output / "experiment.json"
    if manifest.exists():
        if json.loads(manifest.read_text())["settings"] != settings:
            raise ValueError(
                "This folder was made with a different dataset, model, prompt or setting. "
                "Choose a new --output folder."
            )
        return
    output.mkdir(mode=0o700, parents=True, exist_ok=True)
    if any(output.iterdir()):
        raise ValueError("Choose an empty --output folder.")
    (output / ".gitignore").write_text("*\n")
    (output / "runs").mkdir(mode=0o700)
    save(manifest, {"createdAt": datetime.now(UTC).isoformat(), "settings": settings})


async def run_case(workflow: AssessmentWorkflow, dataset: Dataset, case: str) -> dict:
    started_at = datetime.now(UTC).isoformat()
    started = time.monotonic()
    result, error = None, None
    with record_calls() as calls:
        try:
            result = await workflow.evaluate(dataset.sources[case], dataset.info.criteria)
        except TimeoutError:
            error = "RUN_TIMEOUT"
    return {
        "startedAt": started_at,
        "seconds": round(time.monotonic() - started, 3),
        "error": error,
        "result": result,
        "usage": summarise_calls(calls),
        "calls": calls,
    }


async def run_experiment(
    client: InferenceClient,
    dataset: Dataset,
    output: Path,
    variants: list[str],
    repeats: int,
    *,
    max_minutes: float | None = None,
) -> bool:
    """Return whether every planned run is saved; a later call continues from there."""
    served = await client.check_model()
    workflows = {name: AssessmentWorkflow(client, **VARIANTS[name]) for name in variants}
    connection = client.settings
    open_output(
        output,
        {
            "dataset": describe_dataset(dataset),
            "criteria": dataset.info.criteria.model_dump(by_alias=True),
            "variants": {name: workflow.fingerprint for name, workflow in workflows.items()},
            "flow": FLOW_VERSION,
            "servedModel": served,
            "judgementThinking": connection.judgement_thinking,
            "parallelRequests": connection.max_parallel_requests,
            "timeoutSeconds": connection.timeout_seconds,
        },
    )
    started = time.monotonic()
    complete = True
    for repeat, case, variant in plan(dataset, variants, repeats):
        path = run_path(output, repeat, case, variant)
        if path.exists():
            continue
        if max_minutes is not None and time.monotonic() - started >= max_minutes * 60:
            print("The time limit was reached. Run the same command again to continue.")
            complete = False
            break
        record = await run_case(workflows[variant], dataset, case)
        if any(call["error"] in ENDPOINT_ERRORS for call in record["calls"]):
            # A stopped server says nothing about a workflow, so do not count that run.
            try:
                await client.check_model()
            except InferenceError:
                print("Qwen stopped responding. This run was not saved; run again to continue.")
                complete = False
                break
        save(path, {"case": case, "variant": variant, "repeat": repeat, **record})
        overall = (record["result"] or {}).get("overall")
        recommendation = (record["result"] or {}).get("recommendation", record["error"])
        print(
            f"{case} | {variant} | repeat {repeat} | {recommendation} | overall {overall} | "
            f"{record['usage']['calls']} calls | {record['seconds']:.0f}s",
            flush=True,
        )
    write_report(output, dataset)
    return complete


async def run_live(args, dataset: Dataset) -> bool:
    connection = load_inference_config().connection
    if connection is None or connection.provider != "qwen":
        raise SystemExit("Configure the private Qwen connection before a live experiment.")
    async with InferenceClient(connection) as client:
        return await run_experiment(
            client,
            dataset,
            args.output.expanduser(),
            args.variant,
            args.repeats,
            max_minutes=args.max_minutes,
        )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--dataset", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True, help="Private results folder.")
    parser.add_argument(
        "--variant", action="append", choices=VARIANTS, help="Repeat to compare several."
    )
    parser.add_argument("--repeats", type=int, default=1)
    parser.add_argument("--max-minutes", type=float, help="Start no new run after this long.")
    parser.add_argument("--live", action="store_true", help="Call the private Qwen endpoint.")
    args = parser.parse_args()
    args.variant = list(dict.fromkeys(args.variant or ["multi-agent", "single-agent"]))
    if args.repeats < 1:
        parser.error("--repeats must be at least 1.")
    dataset = load_dataset(args.dataset)
    runs = plan(dataset, args.variant, args.repeats)
    print(
        f"{dataset.info.name}: {len(dataset.cases)} cases, {', '.join(args.variant)}, "
        f"{args.repeats} repeat(s), {len(runs)} assessments."
    )
    if not args.live:
        print("Nothing was sent. Add --live to call the private Qwen endpoint.")
        return
    try:
        complete = asyncio.run(run_live(args, dataset))
    except (InferenceError, ValueError) as error:
        raise SystemExit(str(error)) from None
    raise SystemExit(0 if complete else 1)


if __name__ == "__main__":
    main()
