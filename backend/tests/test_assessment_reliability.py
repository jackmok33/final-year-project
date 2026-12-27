"""Bounded retries, repairs and evidence handling in the scored specialists."""

import json

import httpx
import pytest

from app.assessments.flow.orchestrator import AssessmentWorkflow
from app.assessments.shared.documents import SourceDocument
from app.assessments.shared.specialist import RUBRICS, SectionWorkflow
from app.inference.client import InferenceClient
from tests.cv_fixtures import PROJECT, WORK, cv_pdf
from tests.full_assessment_fixtures import CRITERIA, DOCUMENTS, fake_response
from tests.inference_fakes import SETTINGS, completion


def body(request) -> dict:
    return json.loads(request.content)


def is_judge(request) -> bool:
    user = body(request)["messages"][-1]["content"]
    return isinstance(user, str) and user.startswith("Course context and rubric:")


def reply(payload) -> httpx.Response:
    return httpx.Response(200, json=completion(json.dumps(payload)))


def judgements(key="cv", level=2, evidence=("cv-E1",)):
    return {
        "judgements": [
            {
                "criterion": criterion,
                "evidence": list(evidence),
                "reason": "The source describes a specific activity.",
                "level": level,
            }
            for criterion in RUBRICS[key]
        ]
    }


def cv_source(contents=None, pages=1):
    return [SourceDocument("original-cv", contents or DOCUMENTS["cv"], pages)]


@pytest.mark.anyio
async def test_requests_carry_schemas_limited_to_rubric_keys_and_verified_evidence():
    formats = []

    def transport(request):
        formats.append(body(request)["response_format"])
        return fake_response(request)

    async with InferenceClient(SETTINGS, transport=httpx.MockTransport(transport)) as client:
        result = await SectionWorkflow(client, "cv").evaluate(cv_source(), CRITERIA)
    assert result.score == 66.67
    extract, judge = (item["json_schema"]["schema"] for item in formats)
    assert extract["properties"]["quotes"]["maxItems"] == 4
    item = judge["properties"]["judgements"]["items"]
    assert item["properties"]["criterion"]["enum"] == list(RUBRICS["cv"])
    assert item["properties"]["evidence"]["items"]["enum"] == ["cv-E1"]
    assert list(item["properties"]) == ["criterion", "evidence", "reason", "level"]
    assert "academic_requirement" not in judge["properties"]


@pytest.mark.anyio
async def test_one_rejected_judgement_is_repaired_with_the_reason():
    prompts = []

    def transport(request):
        if not is_judge(request):
            return fake_response(request)
        prompts.append(body(request)["messages"][-1]["content"])
        report = judgements()
        if len(prompts) == 1:
            report["judgements"][0]["criterion"] = "invented"
        return reply(report)

    async with InferenceClient(SETTINGS, transport=httpx.MockTransport(transport)) as client:
        result = await SectionWorkflow(client, "cv").evaluate(cv_source(), CRITERIA)
    assert result.score == 66.67
    assert len(prompts) == 2
    assert "previous reply was rejected" not in prompts[0]
    assert "rubric criteria" in prompts[1].split("previous reply was rejected", 1)[1]


@pytest.mark.anyio
async def test_a_second_rejection_becomes_a_review_state():
    calls = []

    def transport(request):
        if not is_judge(request):
            return fake_response(request)
        calls.append(request)
        return reply({"judgements": []})

    async with InferenceClient(SETTINGS, transport=httpx.MockTransport(transport)) as client:
        result = await SectionWorkflow(client, "cv").evaluate(cv_source(), CRITERIA)
    assert result.score is None and result.uncertainty
    assert len(calls) == 2


@pytest.mark.anyio
async def test_a_busy_endpoint_is_retried_before_the_section_is_reviewed():
    attempts = []

    def transport(request):
        attempts.append(request)
        if len(attempts) == 1:
            return httpx.Response(503)
        return fake_response(request)

    async with InferenceClient(SETTINGS, transport=httpx.MockTransport(transport)) as client:
        result = await SectionWorkflow(client, "cv").evaluate(cv_source(), CRITERIA)
    assert result.score == 66.67 and len(attempts) == 3


@pytest.mark.anyio
async def test_authentication_failures_are_not_retried():
    attempts = []

    def transport(request):
        attempts.append(request)
        return httpx.Response(401)

    async with InferenceClient(SETTINGS, transport=httpx.MockTransport(transport)) as client:
        result = await SectionWorkflow(client, "cv").evaluate(cv_source(), CRITERIA)
    assert result.score is None and len(attempts) == 1


@pytest.mark.anyio
async def test_absent_evidence_is_level_zero_without_a_citation():
    def transport(request):
        if not is_judge(request):
            return fake_response(request)
        report = json.loads(
            json.loads(fake_response(request).content)["choices"][0]["message"]["content"]
        )
        report["judgements"][0].update(level=0, evidence=[])
        return reply(report)

    async with InferenceClient(SETTINGS, transport=httpx.MockTransport(transport)) as client:
        result = await SectionWorkflow(client, "cv").evaluate(cv_source(), CRITERIA)
    first_weight = next(iter(RUBRICS["cv"].values()))["weight"]
    assert result.score == round((100 - first_weight) * 2 / 3, 2)


@pytest.mark.anyio
async def test_judge_sees_quotes_in_context_so_long_sections_are_assessed():
    judged = []
    filler_one, filler_two = "Q" * 5000, "W" * 5000

    def transport(request):
        user = body(request)["messages"][-1]["content"]
        if isinstance(user, list):
            text = user[0]["text"]
            return reply({"quotes": [PROJECT if PROJECT in text else WORK]})
        judged.append(user)
        return fake_response(request)

    contents = cv_pdf(((filler_one, PROJECT), (filler_two, WORK)))
    async with InferenceClient(SETTINGS, transport=httpx.MockTransport(transport)) as client:
        result = await SectionWorkflow(client, "cv").evaluate(cv_source(contents, 2), CRITERIA)
    assert result.score == 66.67
    assert PROJECT in judged[0] and WORK in judged[0]
    assert "Q" * 400 not in judged[0] and "W" * 400 not in judged[0]


@pytest.mark.anyio
async def test_an_invalid_summary_is_flagged_without_changing_the_recommendation():
    def transport(request):
        user = body(request)["messages"][-1]["content"]
        if isinstance(user, str) and user.startswith("Validated findings:"):
            return reply({"summary": "Scored 100 in 2026.", "evidence": ["cv-E1"]})
        report = json.loads(
            json.loads(fake_response(request).content)["choices"][0]["message"]["content"]
        )
        for item in report.get("judgements", []):
            item["level"] = 3
        return reply(report)

    async with InferenceClient(SETTINGS, transport=httpx.MockTransport(transport)) as client:
        sources = {kind: [SourceDocument(kind, data, 1)] for kind, data in DOCUMENTS.items()}
        result = await AssessmentWorkflow(client).evaluate(sources, CRITERIA)
    assert result["overall"] == 100 and result["recommendation"] == "Offer"
    assert result["flags"] == [
        {
            "code": "SUMMARY_NEEDS_REVIEW",
            "message": (
                "The generated summary could not be validated. "
                "Review the saved specialist findings."
            ),
            "critical": False,
        }
    ]
    assert "2026" not in result["justification"]["summary"]


@pytest.mark.anyio
async def test_timeouts_are_not_retried_because_the_gpu_may_have_done_the_work():
    attempts = []

    def transport(request):
        attempts.append(request)
        raise httpx.ReadTimeout("slow", request=request)

    async with InferenceClient(SETTINGS, transport=httpx.MockTransport(transport)) as client:
        result = await SectionWorkflow(client, "cv").evaluate(cv_source(), CRITERIA)
    assert result.score is None and len(attempts) == 1


def two_page_cv():
    return cv_source(cv_pdf(((PROJECT,), (WORK,))), 2)


def page_failure(failure, *, pages=(WORK,)):
    """Fail extraction only for pages containing the given text."""

    def transport(request):
        user = body(request)["messages"][-1]["content"]
        if isinstance(user, list):
            text = user[0]["text"]
            if any(page in text for page in pages):
                if isinstance(failure, Exception):
                    raise failure
                return failure
            return reply({"quotes": [PROJECT]})
        return fake_response(request)

    return transport


@pytest.mark.anyio
@pytest.mark.parametrize(
    "failure",
    [
        httpx.Response(200, json=completion("not json")),
        httpx.Response(500),
        httpx.ReadTimeout("slow"),
    ],
)
async def test_one_unusable_page_keeps_the_score_and_is_reported(failure):
    transport = httpx.MockTransport(page_failure(failure))
    async with InferenceClient(SETTINGS, transport=transport) as client:
        result = await SectionWorkflow(client, "cv").evaluate(two_page_cv(), CRITERIA)
    assert result.score == 66.67
    assert "1 page(s) could not be read by the model." in result.uncertainty
    assert result.reading.pages == 2 and result.reading.pages_unread == 1


@pytest.mark.anyio
async def test_a_section_without_any_readable_page_has_no_score():
    transport = httpx.MockTransport(page_failure(httpx.Response(500), pages=(PROJECT, WORK)))
    async with InferenceClient(SETTINGS, transport=transport) as client:
        result = await SectionWorkflow(client, "cv").evaluate(two_page_cv(), CRITERIA)
    assert result.score is None and result.uncertainty


@pytest.mark.anyio
async def test_an_incompletely_read_section_always_goes_to_a_tutor():
    base = page_failure(httpx.Response(500))

    def transport(request):
        user = body(request)["messages"][-1]["content"]
        if isinstance(user, list) and WORK not in user[0]["text"]:
            return fake_response(request)
        response = base(request)
        if isinstance(user, str) and not user.startswith("Validated findings:"):
            report = json.loads(json.loads(response.content)["choices"][0]["message"]["content"])
            for item in report["judgements"]:
                item["level"] = 3
            return reply(report)
        return response

    cv_text = "Designed and tested a survey analysis dashboard"
    contents = cv_pdf(((cv_text, "for a student project."), (WORK,)))
    sources = {kind: [SourceDocument(kind, data, 1)] for kind, data in DOCUMENTS.items()}
    sources["cv"] = [SourceDocument("cv", contents, 2)]
    async with InferenceClient(SETTINGS, transport=httpx.MockTransport(transport)) as client:
        result = await AssessmentWorkflow(client).evaluate(sources, CRITERIA)
    # An Offer score stays visible, but the unread page keeps the decision with a tutor.
    assert result["overall"] == 100 and result["recommendation"] == "Further review"
    assert [flag["code"] for flag in result["flags"]] == ["CV_PAGES_UNREAD"]


@pytest.mark.anyio
async def test_a_busy_or_malformed_english_check_is_tried_again():
    replies = [httpx.Response(503), httpx.Response(200, json=completion("not json"))]

    def transport(request):
        user = body(request)["messages"][-1]["content"]
        if isinstance(user, list) and user[0]["text"].startswith("Page 1 text:") and replies:
            return replies.pop(0)
        return fake_response(request)

    sources = {kind: [SourceDocument(kind, data, 1)] for kind, data in DOCUMENTS.items()}
    async with InferenceClient(SETTINGS, transport=httpx.MockTransport(transport)) as client:
        result = await AssessmentWorkflow(client).evaluate(sources, CRITERIA)
    assert not replies and result["englishEligibility"]["outcome"] == "meets_requirement"
    assert result["flags"] == []
