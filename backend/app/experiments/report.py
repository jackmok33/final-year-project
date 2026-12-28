"""Summarise saved experiment runs as a CSV and a short Markdown comparison.

python -m app.experiments.report --dataset experiments/dev-v1 --output ~/fyp-results/dev-1
"""

import argparse
import csv
import json
from collections import defaultdict
from pathlib import Path
from statistics import fmean, stdev

from app.assessments.shared.contracts import SECTION_KEYS
from app.experiments.dataset import Case, Dataset, expected_section_scores, load_dataset


def mean(values) -> float | None:
    values = list(values)
    return round(fmean(values), 3) if values else None


def share(values) -> float | None:
    return mean(1.0 if value else 0.0 for value in values)


def levels(run: dict) -> dict[tuple[str, str], int | None]:
    """Every rubric level the run returned, keyed by section and criterion."""
    return {
        (section["key"], item["criterion"]): item["level"]
        for section in (run["result"] or {}).get("sections", [])
        for item in section["judgements"]
    }


def run_metrics(run: dict, case: Case) -> dict:
    """Measures for one run. A blank value means the case or run cannot supply it."""
    result = run["result"] or {}
    sections = {section["key"]: section for section in result.get("sections", [])}
    expected = case.expected
    found = levels(run)
    wanted = {
        (key, name): level
        for key, items in expected.levels.items()
        for name, level in items.items()
    }
    pairs = [
        (found[key], level)
        for key, level in wanted.items()
        if level is not None and found.get(key) is not None
    ]
    scores = expected_section_scores(expected)
    # Page-image facts have no text to check against, so they cannot count as matched.
    checked = [
        section["reading"]
        for section in sections.values()
        if section.get("reading") and "academic" not in section
    ]
    kept = sum(reading["quotesKept"] for reading in checked)
    excluded = sum(reading["quotesExcluded"] for reading in checked)
    readings = [section["reading"] for section in sections.values() if section.get("reading")]
    return {
        "case": run["case"],
        "variant": run["variant"],
        "repeat": run["repeat"],
        "error": run["error"],
        "overall": result.get("overall"),
        "recommendation": result.get("recommendation"),
        "recommendationMatches": None
        if expected.recommendation is None
        else result.get("recommendation") == expected.recommendation,
        "academicRequirementMatches": None
        if expected.academic_requirement is None
        else sections.get("academic", {}).get("academicRequirement")
        == expected.academic_requirement,
        "englishMatches": None
        if expected.english_outcome is None
        else result.get("englishEligibility", {}).get("outcome") == expected.english_outcome,
        "sectionsWithoutScore": sum(
            sections.get(key, {}).get("score") is None for key in SECTION_KEYS
        ),
        "levelsExact": share(actual == level for actual, level in pairs),
        "levelError": mean(abs(actual - level) for actual, level in pairs),
        "conflictsLeftUnscored": share(
            key in found and found[key] is None for key, level in wanted.items() if level is None
        ),
        "sectionScoreError": mean(
            abs(sections[key]["score"] - score)
            for key, score in scores.items()
            if score is not None and sections.get(key, {}).get("score") is not None
        ),
        **{f"{key}Score": sections.get(key, {}).get("score") for key in SECTION_KEYS},
        "quoteMatchRate": round(kept / (kept + excluded), 3) if kept + excluded else None,
        "quotesOmitted": sum(reading["quotesOmitted"] for reading in readings),
        "pagesUnread": sum(reading["pagesUnread"] for reading in readings),
        "crossSectionCitations": sum(
            not identity.startswith(f"{key}-")
            for key, section in sections.items()
            for item in section["judgements"]
            for identity in item["evidence"]
        ),
        "seconds": run["seconds"],
        **run["usage"],
    }


def variant_summary(rows: list[dict], runs: list[dict]) -> dict:
    """Average over runs, and measure consistency only between repeats of one case."""

    def column(name):
        return [row[name] for row in rows if row[name] is not None]

    by_case = defaultdict(list)
    for row, run in zip(rows, runs, strict=True):
        by_case[row["case"]].append((row, levels(run)))
    repeated = [items for items in by_case.values() if len(items) > 1]
    spreads, stable_levels = [], []
    for items in repeated:
        overall = [row["overall"] for row, _ in items if row["overall"] is not None]
        if len(overall) > 1:
            spreads.append(stdev(overall))
        for key in set().union(*(found for _, found in items)):
            stable_levels.append(len({found.get(key, "absent") for _, found in items}) == 1)
    return {
        "runs": len(rows),
        "failedRuns": len(column("error")),
        "recommendationAgreement": mean(column("recommendationMatches")),
        "levelsExact": mean(column("levelsExact")),
        "levelError": mean(column("levelError")),
        "sectionScoreError": mean(column("sectionScoreError")),
        "conflictsLeftUnscored": mean(column("conflictsLeftUnscored")),
        "englishAgreement": mean(column("englishMatches")),
        "furtherReviewRate": share(row["recommendation"] == "Further review" for row in rows),
        "sectionsWithoutScore": mean(column("sectionsWithoutScore")),
        "repeatedCases": len(repeated),
        "sameRecommendationEveryRepeat": share(
            len({row["recommendation"] for row, _ in items}) == 1 for items in repeated
        ),
        "sameLevelEveryRepeat": share(stable_levels),
        "overallSpread": mean(spreads),
        "quoteMatchRate": mean(column("quoteMatchRate")),
        "quotesOmitted": mean(column("quotesOmitted")),
        "crossSectionCitations": mean(column("crossSectionCitations")),
        "calls": mean(column("calls")),
        "retries": mean(column("retries")),
        "repairs": mean(column("repairs")),
        "promptTokens": mean(column("promptTokens")),
        "completionTokens": mean(column("completionTokens")),
        "seconds": mean(column("seconds")),
    }


LABELS = {
    "runs": "Assessments",
    "failedRuns": "Assessments that did not finish",
    "recommendationAgreement": "Matches expected recommendation (share)",
    "levelsExact": "Rubric level equals expected level (share)",
    "levelError": "Mean distance from expected level (0-3 scale)",
    "sectionScoreError": "Mean section-score error (points out of 100)",
    "conflictsLeftUnscored": "Conflicting evidence left unscored (share)",
    "englishAgreement": "Matches expected English outcome (share)",
    "furtherReviewRate": "Sent to Further review (share)",
    "sectionsWithoutScore": "Sections without a score, per assessment",
    "repeatedCases": "Cases run more than once",
    "sameRecommendationEveryRepeat": "Same recommendation in every repeat (share of cases)",
    "sameLevelEveryRepeat": "Same rubric level in every repeat (share)",
    "overallSpread": "Standard deviation of overall score between repeats",
    "quoteMatchRate": "Extracted quotes found in the source text (share)",
    "quotesOmitted": "Quotes that did not fit the judgement prompt, per assessment",
    "crossSectionCitations": "Citations from another section's documents, per assessment",
    "calls": "Model calls per assessment",
    "retries": "Retried calls per assessment",
    "repairs": "Repaired replies per assessment",
    "promptTokens": "Prompt tokens per assessment",
    "completionTokens": "Reply tokens per assessment",
    "seconds": "Seconds per assessment",
}


def write_report(output: Path, dataset: Dataset) -> dict:
    cases = {case.id: case for case in dataset.cases}
    settings = json.loads((output / "experiment.json").read_text())["settings"]
    if settings["dataset"]["sha256"] != dataset.sha256:
        raise ValueError("These results were made from a different version of the dataset.")
    runs = [json.loads(path.read_text()) for path in sorted((output / "runs").glob("*.json"))]
    rows = [run_metrics(run, cases[run["case"]]) for run in runs]
    summary = {}
    for variant in settings["variants"]:
        chosen = [index for index, row in enumerate(rows) if row["variant"] == variant]
        summary[variant] = variant_summary([rows[i] for i in chosen], [runs[i] for i in chosen])
    if rows:
        with (output / "results.csv").open("w", newline="") as stream:
            writer = csv.DictWriter(stream, fieldnames=list(rows[0]))
            writer.writeheader()
            writer.writerows(rows)
    (output / "summary.json").write_text(json.dumps(summary, indent=2) + "\n")
    (output / "summary.md").write_text(markdown(settings, summary))
    return summary


def markdown(settings: dict, summary: dict) -> str:
    def cell(value):
        return "n/a" if value is None else f"{value:g}"

    dataset = settings["dataset"]
    lines = [
        f"# {dataset['name']}",
        "",
        f"- Split: {dataset['split']}. Synthetic: {'yes' if dataset['synthetic'] else 'no'}. "
        f"Cases: {len(dataset['cases'])}.",
        f"- Expected answers: {dataset['expectations']}",
        f"- Model: {settings['servedModel'].get('root') or settings['servedModel'].get('id')}. "
        f"Workflow: {settings['flow']}. "
        f"Thinking: {'on' if settings['judgementThinking'] else 'off'}.",
        "- These are descriptive averages. A small case set cannot show a general difference.",
        "",
        "| Measure | " + " | ".join(summary) + " |",
        "|---|" + "---:|" * len(summary),
    ]
    for name, label in LABELS.items():
        values = [summary[variant][name] for variant in summary]
        lines.append(f"| {label} | " + " | ".join(map(cell, values)) + " |")
    return "\n".join(lines) + "\n"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--dataset", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    output = args.output.expanduser()
    write_report(output, load_dataset(args.dataset))
    print((output / "summary.md").read_text())


if __name__ == "__main__":
    main()
