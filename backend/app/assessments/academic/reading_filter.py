"""Remove page-image facts that cannot describe the applicant's own academic record.

Each rule comes from a fault seen when the reader first ran on live Qwen. The rules only
remove facts, so they cannot add support, and the section records how many were removed.
"""

import re

NUMERIC_RESULTS = {"percentage", "gpa", "weighted_average", "arithmetic_average"}
POSTGRADUATE_AWARDS = {"msc", "ma", "mres", "mphil", "mba", "mfa", "med", "llm", "pgdip", "pgcert"}
LANGUAGE_TEST = re.compile(r"\b(IELTS|TOEFL|PTE|Duolingo|English (language )?test)\b", re.I)
# Words that state whether an award was made, unlike a bare start, finish or admission date.
STATUS_WORDS = re.compile(
    r"\b(award\w*|conferr\w*|confer|graduat\w*|complet\w*|incomplete|pass(ed)?|expect\w*|"
    r"enrol\w*|progress|pending|current\w*|continu\w*|ongoing|studying|obtain\w*|granted|"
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
        if LANGUAGE_TEST.search(f"{quote} {fact.get('scale') or ''}"):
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


def remove_unusable_facts(data: dict, course: str) -> tuple[dict, int]:
    """Filter one raw reply before validation; malformed replies pass through unchanged."""
    facts = data.get("facts")
    if not isinstance(facts, list):
        return data, 0
    kept = [
        fact
        for fact in facts
        if not isinstance(fact, dict) or exclusion_reason(fact, course) is None
    ]
    return {**data, "facts": kept}, len(facts) - len(kept)
