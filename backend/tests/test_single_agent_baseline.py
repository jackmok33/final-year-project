"""The single-agent baseline must differ from the specialists only in how work is divided."""

import json

import httpx
import pytest

from app.assessments.baseline.workflow import SingleAgentWorkflow
from app.assessments.flow.config import workflow_fingerprint
from app.assessments.flow.orchestrator import AssessmentWorkflow
from app.assessments.shared.contracts import SECTION_KEYS, SourceEvidence
from app.assessments.shared.documents import SourceDocument
from app.assessments.shared.pdf_pages import MAX_PAGE_TEXT
from app.assessments.shared.specialist import REPAIR_ALLOWANCE
from app.inference.call_log import record_calls
from app.inference.client import MAX_CONTEXT_TOKENS, MAX_PROMPT_CHARACTERS, InferenceClient
from tests.full_assessment_fixtures import CRITERIA, DOCUMENTS, fake_response
from tests.inference_fakes import SETTINGS, completion

SOURCES = {kind: [SourceDocument(kind, data, 1)] for kind, data in DOCUMENTS.items()}


def is_judge(request) -> bool:
    user = json.loads(request.content)["messages"][-1]["content"]
    return isinstance(user, str) and user.startswith("Course context and rubrics:")


async def assess(transport=fake_response, sources=SOURCES):
    async with InferenceClient(SETTINGS, transport=httpx.MockTransport(transport)) as client:
        return await AssessmentWorkflow(client, single_agent=True).evaluate(sources, CRITERIA)


def changed_judgement(change):
    """Return a transport that edits only the combined judgement reply."""

    def transport(request):
        response = fake_response(request)
        if not is_judge(request):
            return response
        report = json.loads(json.loads(response.content)["choices"][0]["message"]["content"])
        change(report)
        return httpx.Response(200, json=completion(json.dumps(report)))

    return transport


@pytest.mark.anyio
async def test_one_judgement_covers_every_section_with_the_same_scoring():
    judged = []

    def transport(request):
        if is_judge(request):
            judged.append(json.loads(request.content))
        return fake_response(request)

    with record_calls() as calls:
        result = await assess(transport)
    assert len(judged) == 1 and judged[0]["max_tokens"] == 2048
    schema = judged[0]["response_format"]["json_schema"]["schema"]
    assert schema["required"] == [*SECTION_KEYS, "academic_requirement", "extracted_grade"]
    assert [section["score"] for section in result["sections"]] == [66.67] * 4
    assert result["overall"] == 66.67 and result["recommendation"] == "Further review"
    assert result["extractedGrade"] == 74 and not result["flags"]
    # Five scored pages, one judgement, one English check and one summary.
    assert len(calls) == 8
    assert {call["agent"] for call in calls} == {"single_agent", "english_test", "summary"}


@pytest.mark.anyio
async def test_a_quote_may_support_another_section_and_is_cited_once_in_the_summary():
    def change(report):
        report["statement"][0]["evidence"] = ["cv-E1"]

    result = await assess(changed_judgement(change))
    statement = result["sections"][2]
    assert "cv-E1" in [item["id"] for item in statement["citations"]]
    ids = [item["id"] for item in result["justification"]["citations"]]
    assert len(ids) == len(set(ids))


@pytest.mark.anyio
@pytest.mark.parametrize(
    "change",
    [
        lambda report: report["cv"][0].update(evidence=["cv-E99"]),
        lambda report: report.pop("cv"),
        # The source never prints 91, so a judgement that relies on it cannot be scored.
        lambda report: (
            report.update(extracted_grade=91.0),
            report["academic"][0].update(reason="The source reports an average of 91%."),
        ),
    ],
)
async def test_an_unsupported_combined_reply_loses_every_section_after_one_repair(change):
    calls = []
    transport = changed_judgement(change)

    def counted(request):
        calls.append(is_judge(request))
        return transport(request)

    result = await assess(counted)
    assert sum(calls) == 2
    assert all(section["score"] is None for section in result["sections"])
    assert result["overall"] is None and result["recommendation"] == "Further review"


@pytest.mark.anyio
async def test_an_unconfirmed_grade_is_left_blank_without_losing_any_section():
    result = await assess(changed_judgement(lambda report: report.update(extracted_grade=91.0)))
    assert [section["score"] for section in result["sections"]] == [66.67] * 4
    assert [section.get("gradeUnconfirmed") for section in result["sections"]] == [True] + [
        None
    ] * 3
    assert result["extractedGrade"] is None
    assert [flag["code"] for flag in result["flags"]] == ["ACADEMIC_GRADE_UNCONFIRMED"]


@pytest.mark.anyio
async def test_a_missing_document_affects_only_its_own_section():
    sources = {kind: value for kind, value in SOURCES.items() if kind != "reference"}
    result = await assess(sources=sources)
    assert [section["score"] for section in result["sections"]] == [66.67, 66.67, 66.67, None]
    assert result["overall"] is None


@pytest.mark.anyio
@pytest.mark.parametrize("max_tokens", [2048, 3072])
async def test_a_large_application_is_reduced_to_fit_the_context_window(max_tokens):
    body = " ".join(f"quote number {index:03d} " + "x" * 130 for index in range(4)) + "y" * 2000
    pages, evidence = [], []
    for key in SECTION_KEYS:
        for page in range(1, 9):
            pages.append((key, page, body, b""))
            for index in range(4):
                start = body.index(f"quote number {index:03d}")
                evidence.append(
                    SourceEvidence(
                        id=f"{key}-E{len(evidence) + 1}",
                        document_id=key,
                        page=page,
                        claim=body[start : start + 140],
                    )
                )
    async with InferenceClient(SETTINGS, transport=httpx.MockTransport(fake_response)) as client:
        agent = SingleAgentWorkflow(client)
    system, user, kept = agent._judge_messages(
        agent._context(CRITERIA, SECTION_KEYS), evidence, pages, max_tokens
    )
    used = len(system.content) + len(user.content) + REPAIR_ALLOWANCE
    assert used <= MAX_PROMPT_CHARACTERS and used / 3 + max_tokens < MAX_CONTEXT_TOKENS
    # Quotes are reduced evenly, so no section loses all its evidence.
    counts = [sum(item.id.startswith(key) for item in kept) for key in SECTION_KEYS]
    assert len(kept) < len(evidence) and min(counts) == max(counts) >= 6


@pytest.mark.anyio
async def test_the_longest_accepted_page_still_fits_the_extraction_prompt():
    async with InferenceClient(SETTINGS, transport=httpx.MockTransport(fake_response)) as client:
        agent = SingleAgentWorkflow(client)
    messages = agent.extract_prompt.format_messages(
        key="references", context=agent._context(CRITERIA, SECTION_KEYS), text="x" * MAX_PAGE_TEXT
    )
    size = sum(len(message.content) for message in messages)
    assert size + REPAIR_ALLOWANCE <= MAX_PROMPT_CHARACTERS


@pytest.mark.anyio
async def test_baseline_is_versioned_separately_and_rejects_page_image_mode():
    normal = workflow_fingerprint(judgement_thinking=False, academic_images=False)
    async with InferenceClient(SETTINGS, transport=httpx.MockTransport(fake_response)) as client:
        assert AssessmentWorkflow(client, academic_images=False).fingerprint == normal
        assert AssessmentWorkflow(client, single_agent=True).fingerprint != normal
        with pytest.raises(ValueError):
            AssessmentWorkflow(client, single_agent=True, academic_images=True)
