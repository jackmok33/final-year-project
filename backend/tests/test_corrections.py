"""Tutor corrections: which apply now, and how each specialist uses them."""

import json

import httpx
import pytest

from app.assessments.academic.workflow import AcademicImageWorkflow
from app.assessments.shared.contracts import SectionJudgement
from app.assessments.shared.corrections import (
    TutorCorrection,
    current_corrections,
    percentage,
    with_correction_rules,
)
from app.assessments.shared.documents import SourceDocument
from app.assessments.shared.specialist import (
    OutputRejected,
    SectionWorkflow,
    check_reported_grade,
)
from app.inference.client import InferenceClient
from tests.full_assessment_fixtures import CRITERIA, DOCUMENTS, QUOTES, fake_response
from tests.inference_fakes import SETTINGS


def saved(original, value, section="academic"):
    return {
        "section": section,
        "original": original,
        "value": value,
        "citation": {"documentId": "doc", "page": 1, "claim": value},
    }


def correction(value, replaces=(), section="academic"):
    return TutorCorrection(
        section=section, value=value, document_id="doc", page=1, replaces=list(replaces)
    )


def judgement(grade):
    return SectionJudgement.model_construct(extracted_grade=grade)


def test_a_correction_of_a_correction_keeps_every_replaced_reading():
    (current,) = current_corrections([saved("65%", "72%"), saved("72%", "74%")])
    assert current.value == "74%" and current.replaces == ["65%", "72%"]
    (undone,) = current_corrections([saved("65%", "72%"), saved("72%", "65%")])
    assert undone.value == "65%" and undone.replaces == ["72%"]


def test_one_fact_can_replace_two_readings_and_sections_stay_separate():
    current = current_corrections(
        [saved("65%", "74%"), saved("66%", "74%"), saved("74%", "Prize", "cv")]
    )
    assert [(c.section, c.value, c.replaces) for c in current] == [
        ("academic", "74%", ["65%", "66%"]),
        ("cv", "Prize", ["74%"]),
    ]


def test_older_numeric_corrections_are_read_as_academic_facts():
    record = {"original": 71, "value": 74, "citation": {"documentId": "d", "page": 2, "claim": "x"}}
    (current,) = current_corrections([record])
    assert (current.section, current.value, current.replaces) == ("academic", "74%", ["71%"])


@pytest.mark.parametrize(
    ("text", "value"),
    [("Average 72.5%", 72.5), ("74", 74), ("74 percent", 74), ("Year 2024", None), ("101%", None)],
)
def test_percentages_are_read_from_corrected_facts(text, value):
    assert percentage(text) == value


def test_only_a_corrected_grade_changes_which_grade_is_accepted():
    pages = [("doc", 1, "Overall average 65%", "")]
    grade = correction("Overall average 72%", ["Overall average 65%"])
    school = correction("University B, 65%", ["University A, 65%"])
    named = correction("University B", ["University A, 65%"])
    assert check_reported_grade(judgement(72), pages, [grade]).extracted_grade == 72
    with pytest.raises(OutputRejected, match="corrected by a tutor"):
        check_reported_grade(judgement(65), pages, [grade])
    for item in (school, named):
        assert check_reported_grade(judgement(65), pages, [item]).extracted_grade == 65


def test_prompts_are_unchanged_without_corrections():
    assert with_correction_rules("Rules", []) == "Rules"
    assert "tutorCorrections" in with_correction_rules("Rules", [correction("74%")])


@pytest.mark.anyio
@pytest.mark.parametrize("image_reader", [False, True])
async def test_the_judge_sees_the_correct_fact_instead_of_the_replaced_reading(image_reader):
    judged = []

    def respond(request):
        user = json.loads(request.content)["messages"][-1]["content"]
        if isinstance(user, str):
            judged.append(request)
        return fake_response(request)

    fact = correction("Overall average: 68 percent.", [QUOTES["transcript"]])
    other = correction("Unrelated CV fact", section="cv")
    source = [SourceDocument("transcript", DOCUMENTS["transcript"], 1)]
    async with InferenceClient(SETTINGS, transport=httpx.MockTransport(respond)) as client:
        agent = (
            AcademicImageWorkflow(client) if image_reader else SectionWorkflow(client, "academic")
        )
        await agent.evaluate(source, CRITERIA, corrections=[fact, other])
    system, user = (m["content"] for m in json.loads(judged[0].content)["messages"])
    assert "settles the" in system
    sent = json.loads(user.rsplit("\n", 1)[1])
    assert sent["tutorCorrections"] == [
        {"id": "academic-C1", "correctFact": fact.value, "replaces": fact.replaces}
    ]
    readings = [item.get("quote") or item.get("claim") for item in sent.get("facts", [])]
    readings += [item.get("claim") or item.get("quote") for item in sent.get("evidence", [])]
    assert QUOTES["transcript"] not in readings and "Unrelated" not in user
