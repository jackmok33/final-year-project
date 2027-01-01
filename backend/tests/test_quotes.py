"""Evidence must be the page's own words, however the PDF spaces or punctuates them."""

import pytest

from app.assessments.shared.contracts import MAX_QUOTE_LENGTH
from app.assessments.shared.corrections import normalise
from app.assessments.shared.quotes import page_quote


@pytest.mark.parametrize(
    ("quote", "page", "claim"),
    [
        # An exact quote is kept as it is.
        ("built a parser", "She built a parser in Rust.", "built a parser"),
        # Stray spaces, missing spaces, capitals and quotation marks.
        (
            "He led the 'Atlas' project",
            'H e led the "Atlas" pro ject',
            'H e led the "Atlas" pro ject',
        ),
        (
            "Name of Award: Example Prize",
            "Name of Award:Example Prize",
            "Name of Award:Example Prize",
        ),
        (
            "Designed a real-time viewer.",
            "I designed a real- time viewer",
            "designed a real- time viewer",
        ),
        ("成绩 GPA 3.21", "成 绩 G P A 3.21 总计", "成 绩 G P A 3.21"),
        # The page decides: the claim shows its grade and its whole words.
        ("Graphics Studio 4.0 A", "Graphics  Studio 4.0 A+ Pass", "Graphics Studio 4.0 A+"),
        ("Able to lead a team", "He was unable to lead a team.", "unable to lead a team."),
        # Text without any spaces stays as matched instead of growing to the whole page.
        (
            "I enjoy computer graphics",
            "x" * 40 + "Ienjoycomputergraphics" + "y" * 40,
            "Ienjoycomputergraphics",
        ),
    ],
)
def test_a_faithful_quote_returns_the_page_text(quote, page, claim):
    page = normalise(page)
    assert page_quote(normalise(quote), page) == claim
    assert claim in page


@pytest.mark.parametrize(
    ("quote", "page"),
    [
        ("Won a national award", "Entered a national competition"),
        ("Students must not submit this form", "Students must now submit this form"),
        # A different or shortened number is a different fact.
        ("Overall average: 71", "Overall average 71.5"),
        ("Overall average: 1.5", "Overall average 71.5"),
        ("Overall average: 715", "Overall average 71.5"),
        ("Final grade was 1/10", "Final grade was 1/100"),
        # A value from another row or column is not evidence for this label.
        ("Databases 81", "Databases 57 Robotics 81"),
        ("Degree result: 2:1", "Degree result Subject Example University 2:1"),
        # Too short to identify anything.
        ("A+ 4.0", "Graphics A+ 4.0"),
        ("-- 4 --- -", "Level 4"),
    ],
)
def test_an_unsupported_quote_is_excluded(quote, page):
    assert page_quote(normalise(quote), normalise(page)) is None


def test_only_a_quote_at_the_length_limit_may_lose_its_cut_last_word():
    sentence = " ".join(["measured the renderers with care"] * 4)
    page = f"We {sentence} computationally and reported it."
    cut = f"{sentence} computably"
    assert MAX_QUOTE_LENGTH - 20 <= len(cut) <= MAX_QUOTE_LENGTH
    assert page_quote(cut, page) == sentence
    assert page_quote("measured the renderers computably", page) is None
