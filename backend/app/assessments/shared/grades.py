"""Decide whether a source really states the overall percentage that the model reported."""

import re
from collections.abc import Iterable


def spaced(label: str) -> str:
    """Match a label even when the PDF text separates its letters, as in "W A M"."""
    return r"\s*".join(re.escape(letter) for letter in label if not letter.isspace())


# Labels that name one average for the whole degree. An arithmetic average is left out
# because a transcript may print it beside the weighted one.
AVERAGE_LABELS = (
    "weighted average mark",
    "weighted average",
    "overall average mark",
    "overall average",
    "final average",
    "WAM",
    "加权平均分",
    "加權平均分",
)
LABEL = "|".join(spaced(label) for label in AVERAGE_LABELS)
# An average for only part of the degree must not be read as the overall one.
PARTIAL = re.compile(
    r"(?:semester|term|trimester|year|level|stage|part|module|subject|major|学期|学年|專業|专业)"
    r"[^.;]{0,20}$",
    re.I,
)
# Averages on 4, 10, 20 or 30-point scales fall below this, so they are never confirmed.
LOWEST_UNSIGNED_AVERAGE = 50


def states_percentage(text: str, grade: float) -> bool:
    """Accept a percent sign beside the number, or a label that can only mean a percentage."""
    number = rf"(?<![\d.]){re.escape(f'{grade:g}')}(?:\.0+)?"
    # Tables often print the sign in the heading, as in "Overall average (%) 71.5".
    signed = rf"{number}\s*(?:%|percent\b)|\(\s*%\s*\)\s*:?\s*{number}(?!\.?\d)"
    if re.search(signed, text, re.I):
        return True
    if grade < LOWEST_UNSIGNED_AVERAGE:
        return False
    labelled = (
        rf"(?<![a-z])(?:{LABEL})\s*(?:\(\s*WAM\s*\))?\s*[:：=]?\s*{number}"
        rf"(?!\.?\d|\s*(?:/|out\s+of)(?!\s*100(?!\.?\d)))"
    )
    return any(
        not PARTIAL.search(text[max(0, match.start() - 40) : match.start()])
        for match in re.finditer(labelled, text, re.I)
    )


def mentions(text: str, grade: float) -> bool:
    return any(float(number) == grade for number in re.findall(r"\d+(?:\.\d+)?", text))


def prints(texts: Iterable[str], grade: float) -> bool:
    return any(mentions(text, grade) for text in texts)
