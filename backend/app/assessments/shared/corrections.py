"""Tutor corrections: which ones apply now, and how a specialist sees them as evidence."""

import re
import unicodedata
from pathlib import Path

from app.api import ApiModel
from app.assessments.shared.contracts import SectionKey, SourceEvidence

CORRECTIONS_PROMPT = Path(__file__).parent / "prompts/corrections-v1.md"
PUNCTUATION = str.maketrans({"‘": "'", "’": "'", "“": '"', "”": '"', "–": "-", "—": "-"})


class TutorCorrection(ApiModel):
    section: SectionKey
    value: str
    document_id: str
    page: int
    # Every reading this fact replaces, including ones an earlier correction replaced.
    replaces: list[str] = []


def normalise(text: str) -> str:
    """Compare quotes and pages without ligature, smart-quote or whitespace differences."""
    return " ".join(unicodedata.normalize("NFKC", text).translate(PUNCTUATION).split())


def correction_record(saved: dict) -> dict:
    """Read a saved correction, including older ones that held only a grade as a number."""
    if "section" in saved:
        return saved
    original = saved["original"]
    return {
        **saved,
        "section": "academic",
        "original": None if original is None else f"{original:g}%",
        "value": f"{saved['value']:g}%",
    }


def current_corrections(saved: list[dict]) -> list[TutorCorrection]:
    """Apply corrections in order, so correcting a correction replaces the earlier one."""
    current: list[TutorCorrection] = []
    for record in map(correction_record, saved):
        superseded = {normalise(text) for text in (record["original"], record["value"]) if text}
        replaces = [record["original"]] if record["original"] else []
        kept = []
        for earlier in current:
            if earlier.section == record["section"] and normalise(earlier.value) in superseded:
                replaces = [*earlier.replaces, *replaces]
            else:
                kept.append(earlier)
        current = [
            *kept,
            TutorCorrection(
                section=record["section"],
                value=record["value"],
                document_id=record["citation"]["documentId"],
                page=record["citation"]["page"],
                replaces=[
                    text
                    for text in dict.fromkeys(replaces)
                    if normalise(text) != normalise(record["value"])
                ],
            ),
        ]
    return current


def percentage(text: str) -> float | None:
    """The first percentage in a corrected fact; a bare number also counts as one."""
    match = re.search(r"(?<![\d.])(\d{1,3}(?:\.\d+)?)\s*(?:%|percent\b|$)", text, re.I)
    return float(match[1]) if match and float(match[1]) <= 100 else None


def replaced_readings(corrections: list[TutorCorrection]) -> set[str]:
    return {normalise(text) for item in corrections for text in item.replaces}


def correction_evidence(key: str, corrections: list[TutorCorrection]) -> list[SourceEvidence]:
    return [
        SourceEvidence(
            id=f"{key}-C{number}",
            document_id=item.document_id,
            page=item.page,
            claim=item.value,
            tutor_correction=True,
        )
        for number, item in enumerate(corrections, 1)
    ]


def correction_facts(key: str, corrections: list[TutorCorrection]) -> list[dict]:
    """What the judge reads; the tutor's reason and account are never sent to the model."""
    return [
        {"id": f"{key}-C{number}", "correctFact": item.value, "replaces": item.replaces}
        for number, item in enumerate(corrections, 1)
    ]


def with_correction_rules(system: str, corrections: list[TutorCorrection]) -> str:
    """Leave the prompt untouched unless a tutor corrected something in this section."""
    if not corrections:
        return system
    return f"{system}\n\n## Tutor corrections\n\n{CORRECTIONS_PROMPT.read_text()}"
