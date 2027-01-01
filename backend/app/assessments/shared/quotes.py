"""Find the page text behind a model's quote, so evidence is always the document's own words."""

from app.assessments.shared.contracts import MAX_QUOTE_LENGTH

MIN_QUOTE_LENGTH = 8
# Replies stop at the quote length limit, often part-way through the last word.
CUT_QUOTE_LENGTH = MAX_QUOTE_LENGTH - 20
# Marks inside a number or a grade carry meaning, such as 71.5, 10/10 and 2:1.
NUMBER_MARKS = ".,:/-%"
# How far a match may grow to finish the words it starts and ends in, in characters.
WORD_REACH = 20


def _essentials(text: str) -> tuple[str, list[int]]:
    """Letters, digits and number marks only, each with its position in the text."""
    characters: list[str] = []
    positions: list[int] = []
    for index, character in enumerate(text):
        inside_number = (
            character in NUMBER_MARKS
            and text[index - 1 : index].isdigit()
            and text[index + 1 : index + 2].isdigit()
        )
        if character.isalnum() or inside_number:
            for folded in character.casefold():
                characters.append(folded)
                positions.append(index)
    return "".join(characters), positions


def _cuts_number(text: str, start: int, end: int) -> bool:
    """Whether a match stops inside a number, such as 71 within 71.5."""

    def joined(left: str, right: str) -> bool:
        return left[-1:].isdigit() and (
            right[:1].isdigit() or (right[:1] in NUMBER_MARKS[:-1] and right[1:2].isdigit())
        )

    before, after = text[:start], text[end:]
    starts_inside = text[start].isdigit() and (
        before[-1:].isdigit() or (before[-1:] in tuple(NUMBER_MARKS) and before[-2:-1].isdigit())
    )
    return starts_inside or joined(text[start:end], after)


def _whole_words(text: str, start: int, end: int) -> str:
    """Grow to the surrounding spaces, so "able" in "unable" is shown as "unable".

    Some PDF text has no spaces at all; a side without a nearby space stays as matched.
    """
    first = text.rfind(" ", 0, start) + 1
    last = text.find(" ", end)
    last = len(text) if last < 0 else last
    return text[
        first if start - first <= WORD_REACH else start : last if last - end <= WORD_REACH else end
    ]


def _exact(quote: str, text: str) -> str | None:
    """Keep the quote itself, unless it stops inside a longer word, number or grade."""
    found = text.find(quote)
    while found >= 0:
        end = found + len(quote)
        if not _cuts_number(text, found, end):
            neighbours = text[max(found - 1, 0) : found] + text[end : end + 1]
            inside_word = any(mark.isalnum() or mark == "+" for mark in neighbours)
            return _whole_words(text, found, end) if inside_word else quote
        found = text.find(quote, found + 1)
    return None


def _respaced(quote: str, text: str) -> str | None:
    """Match letters, digits and number marks, then return the page's own wording."""
    wanted, _ = _essentials(quote)
    if len(wanted) < MIN_QUOTE_LENGTH - 2:
        return None
    available, positions = _essentials(text)
    found = available.find(wanted)
    while found >= 0:
        start, end = positions[found], positions[found + len(wanted) - 1] + 1
        if not _cuts_number(text, start, end):
            return _whole_words(text, start, end)
        found = available.find(wanted, found + 1)
    return None


def page_quote(quote: str, text: str) -> str | None:
    """Return the page's own wording for a quote, or None when the page does not state it.

    Both arguments are already normalised. Only spacing, punctuation and capitals may
    differ, because PDF text often has stray spaces that the printed page does not show.
    """
    if len(quote) < MIN_QUOTE_LENGTH:
        return None
    claim = _exact(quote, text) or _respaced(quote, text)
    if claim is None and len(quote) >= CUT_QUOTE_LENGTH and " " in quote:
        claim = _respaced(quote.rsplit(" ", 1)[0], text)
    return claim
