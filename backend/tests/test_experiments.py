"""The committed development cases, the resumable runner and its measures."""

import csv
import json
from pathlib import Path
from types import SimpleNamespace

import httpx
import pytest

from app.assessments.flow.orchestrator import AssessmentWorkflow
from app.assessments.shared.contracts import SECTION_KEYS, SectionResult
from app.experiments import run as runner
from app.experiments.dataset import expected_section_scores, load_dataset
from app.experiments.pdf import text_pdf
from app.experiments.report import run_metrics, write_report
from app.inference.client import InferenceClient
from tests.full_assessment_fixtures import CRITERIA, QUOTES, fake_response
from tests.inference_fakes import SETTINGS

EXPERIMENTS = Path(__file__).parents[1] / "experiments"
DEV_SET = EXPERIMENTS / "dev-v1"
MODELS = {"data": [{"id": "admissions-qwen", "root": "/models/test", "max_model_len": 8192}]}


def small_dataset(root):
    """One case whose text matches the replies that the shared fake model can give."""
    (root / "cases").mkdir(parents=True)
    criteria = CRITERIA.model_dump(by_alias=True)
    (root / "dataset.json").write_text(
        json.dumps(
            {
                "name": "test",
                "split": "development",
                "synthetic": True,
                "expectations": "Test only.",
                "criteria": criteria,
            }
        )
    )
    documents = [{"type": kind, "pages": [[quote]]} for kind, quote in QUOTES.items()]
    (root / "cases/one.json").write_text(
        json.dumps(
            {
                "id": "one",
                "description": "Test",
                "documents": documents,
                "expected": {
                    "recommendation": "Offer",
                    "levels": {"cv": dict(relevance=2, contribution=3, outcome_or_evaluation=None)},
                },
            }
        )
    )
    return load_dataset(root)


def model(request):
    if request.url.path.endswith("/models"):
        return httpx.Response(200, json=MODELS)
    return fake_response(request)


async def experiment(dataset, output, *, transport=model, variants=None, repeats=2, **options):
    async with InferenceClient(SETTINGS, transport=httpx.MockTransport(transport)) as client:
        return await runner.run_experiment(
            client, dataset, output, variants or ["multi-agent", "single-agent"], repeats, **options
        )


@pytest.mark.parametrize(
    ("name", "split", "count", "without_answer"),
    [
        ("dev-v1", "development", 6, ["conflicting-grades"]),
        ("heldout-v1", "held-out", 12, []),
    ],
)
def test_committed_cases_load_and_expected_answers_follow_the_scoring_rules(
    name, split, count, without_answer
):
    dataset = load_dataset(EXPERIMENTS / name)
    assert dataset.info.synthetic and dataset.info.split == split
    assert len(dataset.cases) == count
    # Different grades in different documents are accepted, so that case has no set answer.
    unjudged = [case.id for case in dataset.cases if case.expected.recommendation is None]
    assert unjudged == without_answer
    for case in dataset.cases:
        if case.id in unjudged:
            continue
        scores = expected_section_scores(case.expected)
        sections = {
            key: SectionResult(
                key=key,
                score=scores.get(key),
                academic_requirement=case.expected.academic_requirement or "needs_review",
            )
            for key in SECTION_KEYS
        }
        routed = AssessmentWorkflow.score(
            SimpleNamespace(),
            {
                "criteria": dataset.info.criteria,
                "sections": sections,
                "english": {"outcome": case.expected.english_outcome},
            },
        )
        assert routed["recommendation"] == case.expected.recommendation, case.id


def test_synthetic_pages_escape_text_and_refuse_overflow():
    assert text_pdf([["Marks (percent) \\ notes"]]).startswith(b"%PDF")
    with pytest.raises(ValueError):
        text_pdf([["line"] * 60])


def test_plan_rotates_variants_and_a_dry_run_sends_nothing(monkeypatch, tmp_path, capsys):
    dataset = small_dataset(tmp_path / "data")
    assert [run[2] for run in runner.plan(dataset, ["a", "b"], 2)] == ["b", "a", "a", "b"]
    output = tmp_path / "out"
    monkeypatch.setattr(
        "sys.argv", ["run", "--dataset", str(tmp_path / "data"), "--output", str(output)]
    )
    runner.main()
    assert "Nothing was sent" in capsys.readouterr().out and not output.exists()


@pytest.mark.anyio
async def test_runs_are_private_resumable_and_summarised(tmp_path):
    dataset = small_dataset(tmp_path / "data")
    output = tmp_path / "out"
    assert await experiment(dataset, output, repeats=1)
    first = {path.name: path.stat().st_mtime_ns for path in (output / "runs").iterdir()}
    assert len(first) == 2 and (output.stat().st_mode & 0o077) == 0
    assert all((path.stat().st_mode & 0o077) == 0 for path in (output / "runs").iterdir())
    assert await experiment(dataset, output, repeats=2)
    later = {path.name: path.stat().st_mtime_ns for path in (output / "runs").iterdir()}
    assert len(later) == 4 and first.items() <= later.items()

    summary = json.loads((output / "summary.json").read_text())
    multi, single = summary["multi-agent"], summary["single-agent"]
    assert multi["runs"] == 2 and multi["repeatedCases"] == 1
    assert multi["sameLevelEveryRepeat"] == 1 and multi["overallSpread"] == 0
    assert multi["levelsExact"] == 0.5 and multi["levelError"] == 0.5
    assert multi["conflictsLeftUnscored"] == 0 and multi["recommendationAgreement"] == 0
    assert single["calls"] < multi["calls"]
    with (output / "results.csv").open() as stream:
        assert len(list(csv.DictReader(stream))) == 4
    assert "| Model calls per assessment |" in (output / "summary.md").read_text()

    with pytest.raises(ValueError):
        await experiment(dataset, output, variants=["multi-agent"])


@pytest.mark.anyio
async def test_a_stopped_server_ends_the_experiment_without_saving_that_run(tmp_path):
    dataset = small_dataset(tmp_path / "data")
    calls = 0

    def stops(request):
        nonlocal calls
        calls += 1
        if calls > 3:
            raise httpx.ConnectError("stopped")
        return model(request)

    assert not await experiment(dataset, tmp_path / "out", transport=stops)
    assert not list((tmp_path / "out/runs").iterdir())


@pytest.mark.anyio
async def test_the_time_limit_starts_no_new_run(tmp_path):
    dataset = small_dataset(tmp_path / "data")
    assert not await experiment(dataset, tmp_path / "out", max_minutes=0)
    assert not list((tmp_path / "out/runs").iterdir())


def test_a_run_that_did_not_finish_is_counted_not_hidden(tmp_path):
    dataset = small_dataset(tmp_path / "data")
    run = {
        "case": "one",
        "variant": "multi-agent",
        "repeat": 1,
        "error": "RUN_TIMEOUT",
        "result": None,
        "seconds": 1,
        "usage": {},
    }
    metrics = run_metrics(run, dataset.cases[0])
    assert metrics["overall"] is None and metrics["sectionsWithoutScore"] == 4
    assert metrics["recommendationMatches"] is False and metrics["levelsExact"] is None


def test_results_from_a_changed_dataset_are_not_scored(tmp_path):
    dataset = small_dataset(tmp_path / "data")
    (tmp_path / "experiment.json").write_text(
        json.dumps({"settings": {"dataset": {"sha256": "different"}}})
    )
    with pytest.raises(ValueError):
        write_report(tmp_path, dataset)
