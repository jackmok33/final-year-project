"""Correct page-image readings that misdescribe the applicant's own academic record.

Each rule comes from a fault seen in the live Qwen runs of 28 December 2026. The rules
remove or relabel facts and never add one. The section records how many were removed.
"""

import re

NUMERIC_RESULTS = {"percentage", "gpa", "weighted_average", "arithmetic_average"}
POSTGRADUATE_AWARDS = {"msc", "ma", "mres", "mphil", "mba", "mfa", "med", "llm", "pgdip", "pgcert"}
LANGUAGE_TEST = re.compile(r"\b(IELTS|TOEFL|PTE|Duolingo|English (language )?test)\b", re.I)
# These labels belong to a language test only on a page that also names one.
LANGUAGE_SCORES = re.compile(r"\b(overall score|listening|reading|writing|speaking)\b", re.I)
# Words that state whether an award was made, unlike a bare start, finish or admission date.
STATUS_WORDS = re.compile(
    r"\b(award\w*|conferr\w*|confer|graduat\w*|complet\w*|incomplete|pass(ed)?|expect\w*|"
    r"enrolled|enrolling|progress|pending|current\w*|continu\w*|ongoing|studying|obtain\w*|granted|"
    r"withdr\w*|yes|no|not)\b",
    re.I,
)


def words(text: str) -> set[str]:
    return set(re.findall(r"\w+", text.lower().replace(".", "")))


def exclusion_reason(fact: dict, course: str) -> str | None:
    """Explain why a fact is unusable, or return None to keep it."""
    kind = fact.get("kind")
    value, quote = str(fact.get("value") or ""), str(fact.get("quote") or "")
    if kind == "overall_result":
        if fact.get("result_type") in NUMERIC_RESULTS and not re.search(r"\d", value):
            return "definition"
        if fact.get("result_type") == "not_applicable" and not re.search(r"\d", value):
            return "definition"
    if LANGUAGE_TEST.search(f"{value} {quote} {fact.get('scale') or ''}"):
        return "language_test"
    # Without a postgraduate title, a course name could equal the applicant's own degree.
    applied_for = words(course)
    if (
        kind in {"qualification", "subject", "completion"}
        and applied_for & POSTGRADUATE_AWARDS
        and (applied_for <= words(quote) or applied_for <= words(value))
    ):
        return "course_applied_for"
    # Other languages are kept, because these status words are English.
    if kind == "completion" and quote.isascii() and not STATUS_WORDS.search(quote):
        return "no_completion_status"
    return None


def clean_reading(data: dict, course: str) -> tuple[dict, int]:
    """Correct one raw reply before validation; malformed replies pass through unchanged."""
    facts = data.get("facts")
    if not isinstance(facts, list) or not all(isinstance(fact, dict) for fact in facts):
        return data, 0
    reasons = [exclusion_reason(fact, course) for fact in facts]
    names_language_test = "language_test" in reasons
    kept = []
    for fact, reason in zip(facts, reasons, strict=True):
        if reason is not None or (
            names_language_test
            and fact.get("kind") in {"overall_result", "module_result"}
            and LANGUAGE_SCORES.search(str(fact.get("quote") or ""))
        ):
            continue
        if fact.get("kind") == "overall_result" and fact.get("result_type") == "not_applicable":
            # For example, a number of courses not passed: keep it, but not as a result.
            fact = {**fact, "kind": "credit_summary"}
        kept.append(fact)
    cleaned = {**data, "facts": kept}
    if data.get("page_type") == "other" and any(
        fact.get("kind") == "qualification" for fact in kept
    ):
        # Asked to repair this contradiction, Qwen dropped the applicant's qualification.
        cleaned["page_type"] = "academic"
    return cleaned, len(facts) - len(kept)


UK_CLASSES = (
    ("2:1", r"2[:.]1|upper second|second class.*\bupper|\bii ?\(?i\)?$"),
    ("2:2", r"2[:.]2|lower second|second class.*\blower|\bii ?\(?ii\)?$"),
    ("first", r"\bfirst\b|\b1st\b"),
    ("third", r"\bthird\b|\b3rd\b"),
)


def same_class_name(value: str) -> str:
    """Give the printed forms of one UK degree class a single name for comparison."""
    text = value.strip().lower()
    return next((name for name, pattern in UK_CLASSES if re.search(pattern, text)), text)
