"""Which printed averages confirm a reported grade, and what happens when none does."""

import json

import httpx
import pytest

from app.assessments.flow.orchestrator import AssessmentWorkflow
from app.assessments.shared.contracts import SectionResult
from app.assessments.shared.documents import SourceDocument
from app.assessments.shared.grades import states_percentage
from app.inference.client import InferenceClient
from tests.full_assessment_fixtures import CRITERIA, DOCUMENTS, fake_response
from tests.inference_fakes import SETTINGS, completion


@pytest.mark.parametrize(
    ("page", "grade"),
    [
        ("Overall 71.5%", 71.5),
        ("Overall 71.5 percent", 71.5),
        # The sign may be in the heading.
        ("Overall average (%) 71.5", 71.5),
        ("Overall average (%): 71", 71),
        # A label that names one average for the whole degree needs no sign.
        ("Credits 120 W A M 76.41 A A M 78.9", 76.41),
        ("加 权 平 均 分 76.41", 76.41),
        ("Weighted average mark: 76.41", 76.41),
        ("Weighted average (WAM): 76.41", 76.41),
        ("Overall average 71.5", 71.5),
        ("Weighted average 76.41/100", 76.41),
        ("Weighted average 76.41 out of 100", 76.41),
    ],
)
def test_a_clearly_labelled_overall_percentage_is_confirmed(page, grade):
    assert states_percentage(page, grade)


@pytest.mark.parametrize(
    ("page", "grade"),
    [
        # Part of a longer number, or a different number.
        ("Overall average (%) 71.5", 71),
        ("Overall average (%) 71.5", 1.5),
        ("Weighted average 76.41", 76),
        ("Weighted average 76.41", 6.41),
        # A percentage that belongs to something else.
        ("Coursework 40% 71.5", 71.5),
        # No label, or a label for something other than the overall average.
        ("Robotics 71.5", 71.5),
        ("Overall credits 71.5", 71.5),
        ("A A M 78.9", 78.9),
        ("Program 76.41", 76.41),
        # Only part of the degree.
        ("Semester 2 weighted average 76.41", 76.41),
        ("Year 1 overall average: 76.41", 76.41),
        ("2023 学年 加权平均分 76.41", 76.41),
        # Another scale.
        ("Weighted average 3.6", 3.6),
        ("Weighted average 17.5", 17.5),
        ("Weighted average 99/110", 99),
        ("Weighted average 99 out of 110", 99),
    ],
)
def test_an_unclear_number_is_not_confirmed(page, grade):
    assert not states_percentage(page, grade)


async def assess(grade, reason="The source describes relevant study."):
    judged = []

    def transport(request):
        response = fake_response(request)
        report = json.loads(json.loads(response.content)["choices"][0]["message"]["content"])
        if "extracted_grade" in report:
            judged.append(request)
            report["extracted_grade"] = grade
            for item in report["judgements"]:
                item["reason"] = reason
        return httpx.Response(200, json=completion(json.dumps(report)))

    sources = {kind: [SourceDocument(kind, data, 1)] for kind, data in DOCUMENTS.items()}
    async with InferenceClient(SETTINGS, transport=httpx.MockTransport(transport)) as client:
        result = await AssessmentWorkflow(client, academic_images=False).evaluate(sources, CRITERIA)
    return result, len(judged)


@pytest.mark.anyio
async def test_an_unconfirmed_grade_is_left_blank_and_sent_to_a_tutor():
    result, attempts = await assess(91.0)
    academic = result["sections"][0]
    assert attempts == 2  # The model still gets one chance to correct itself.
    assert academic["score"] == 66.67 and result["overall"] == 66.67
    assert academic["extractedGrade"] is None and result["extractedGrade"] is None
    assert "left blank" in academic["uncertainty"]
    (flag,) = result["flags"]
    assert flag["code"] == "ACADEMIC_GRADE_UNCONFIRMED" and flag["critical"]
    assert "original document" in flag["message"]
    assert result["recommendation"] == "Further review"
    # Re-scoring another section reads this one back, so the warning must survive saving.
    assert SectionResult.model_validate(academic).grade_unconfirmed


@pytest.mark.anyio
async def test_a_score_never_relies_on_a_grade_the_source_does_not_print():
    result, _ = await assess(91.0, reason="The source reports an overall average of 91%.")
    academic = result["sections"][0]
    assert academic["score"] is None and result["overall"] is None
    assert "does not print" in academic["uncertainty"]
    assert result["flags"][0]["code"] == "ACADEMIC_NEEDS_REVIEW"


@pytest.mark.anyio
async def test_a_confirmed_grade_adds_no_warning():
    result, attempts = await assess(74.0)
    assert attempts == 1 and result["extractedGrade"] == 74 and not result["flags"]
    assert "gradeUnconfirmed" not in result["sections"][0]
