"""Image-only reading, mark scope, eligibility guards and source provenance."""

import base64
import copy
import io
import json

import httpx
import pytest
from PIL import Image, ImageDraw, ImageFont
from pypdf import PdfReader, PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

from app.assessments.academic.pdf_images import prepare_images
from app.assessments.academic.reading_filter import clean_reading, exclusion_reason, same_class_name
from app.assessments.academic.schemas import AcademicFact, AcademicRecord, ImageFact
from app.assessments.academic.workflow import (
    AcademicImageWorkflow,
    eligibility_notes,
    final_percentage,
)
from app.assessments.flow.config import academic_images_enabled, workflow_fingerprint
from app.assessments.flow.orchestrator import AssessmentWorkflow
from app.assessments.shared.documents import SourceDocument
from app.assessments.shared.specialist import RUBRICS
from app.inference.client import InferenceClient
from tests.cv_fixtures import cv_pdf
from tests.full_assessment_fixtures import CRITERIA, DOCUMENTS, fake_response
from tests.inference_fakes import SETTINGS, completion


def fact(
    kind="overall_result",
    value="62.5",
    result_type="percentage",
    scope="award",
    scale="%",
    quote="Award Average (%) 62.5",
):
    return dict(
        kind=kind, value=value, result_type=result_type, scope=scope, scale=scale, quote=quote
    )


def awarded():
    return fact("completion", "awarded", "not_applicable", "award", None, "Degree awarded")


def reading(facts=None, page_type="academic", unreadable=None):
    return dict(
        page_type=page_type,
        facts=facts if facts is not None else [fact(), awarded()],
        unreadable_fields=unreadable or [],
    )


def reply(payload):
    return httpx.Response(200, json=completion(json.dumps(payload)))


def responder(page=None, judge_change=None, calls=None):
    def respond(request):
        payload = json.loads(request.content)
        if calls is not None:
            calls.append(payload)
        user = payload["messages"][-1]["content"]
        if isinstance(user, list) and user[0]["text"].startswith("Academic page image."):
            return reply(copy.deepcopy(page if page is not None else reading()))
        if isinstance(user, str) and user.startswith("Academic image findings:"):
            findings = json.loads(user.split("\n", 1)[1])
            report = {
                "judgements": [
                    {
                        "criterion": key,
                        "level": 2,
                        "evidence": [findings["facts"][0]["id"]],
                        "reason": "A specific result is recorded.",
                    }
                    for key in RUBRICS["academic"]
                ],
                "academic_requirement": "met",
            }
            if judge_change:
                judge_change(report)
            return reply(report)
        return fake_response(request)

    return respond


async def run(page=None, documents=None, judge_change=None, calls=None):
    async with InferenceClient(
        SETTINGS, transport=httpx.MockTransport(responder(page, judge_change, calls))
    ) as client:
        return await AcademicImageWorkflow(client).evaluate(
            documents or [SourceDocument("original-transcript", mismatched_pdf(), 1)],
            CRITERIA,
        )


def scanned_pdf():
    with Image.new("RGB", (700, 900), "white") as image:
        draw = ImageDraw.Draw(image)
        font = ImageFont.load_default(size=32)
        lines = ("BSc Computer Science", "Degree awarded", "Award Average (%) 62.5")
        for index, line in enumerate(lines):
            draw.text((50, 100 + index * 70), line, fill="black", font=font)
        output = io.BytesIO()
        image.save(output, "PDF")
        return output.getvalue()


def mismatched_pdf():
    """The visible page is correct, but its hidden PDF text layer is different."""
    writer = PdfWriter(clone_from=io.BytesIO(scanned_pdf()))
    page = writer.pages[0]
    page["/Resources"][NameObject("/Font")] = DictionaryObject(
        {
            NameObject("/F1"): DictionaryObject(
                {
                    NameObject("/Type"): NameObject("/Font"),
                    NameObject("/Subtype"): NameObject("/Type1"),
                    NameObject("/BaseFont"): NameObject("/Helvetica"),
                }
            )
        }
    )
    stream = DecodedStreamObject()
    stream.set_data(
        page.get_contents().get_data()
        + b"\nBT /F1 12 Tf 3 Tr 1 0 0 1 20 20 Tm (Different embedded text) Tj ET\n"
    )
    page.replace_contents(stream)
    output = io.BytesIO()
    writer.write(output)
    return output.getvalue()


@pytest.mark.anyio
async def test_visual_reading_does_not_require_matching_embedded_text_and_keeps_page():
    extracted = PdfReader(io.BytesIO(mismatched_pdf())).pages[0].extract_text()
    assert "Different embedded text" in extracted and "62.5" not in extracted
    calls = []
    result = await run(calls=calls)
    assert result.score == 66.67 and result.extracted_grade == 62.5
    assert result.academic_requirement == "met"
    assert result.citations[0].document_id == "original-transcript"
    assert result.citations[0].page == 1
    image_request = calls[0]
    text = image_request["messages"][-1]["content"][0]["text"]
    assert "Different embedded text" not in text and "Page text:" not in text
    assert image_request["max_tokens"] == 1536
    assert not image_request["chat_template_kwargs"]["enable_thinking"]
    assert result.academic.facts[0].fact.quote == "Award Average (%) 62.5"
    assert result.model_dump(by_alias=True)["academic"]["inputMode"] == "page-images-v1"


@pytest.mark.anyio
async def test_scanned_pdf_is_actually_sent_to_qwen_instead_of_skipped():
    contents = scanned_pdf()
    assert not PdfReader(io.BytesIO(contents)).pages[0].extract_text()
    result = await run(documents=[SourceDocument("scan", contents, 1)])
    assert result.score == 66.67 and result.citations[0].document_id == "scan"


def test_renderer_never_calls_pdf_text_extraction(monkeypatch):
    def unexpected(*args, **kwargs):
        pytest.fail("Academic image preparation must not extract PDF text")

    from pypdf._page import PageObject

    monkeypatch.setattr(PageObject, "extract_text", unexpected)
    prepared = prepare_images(cv_pdf((("Synthetic transcript",),)))
    assert len(prepared) == 1 and prepared[0]["text"] == ""
    for region in ("png", "top", "bottom"):
        with Image.open(io.BytesIO(base64.b64decode(prepared[0][region]))) as image:
            assert max(image.size) <= 1536
            assert max(image.size) > 1024


@pytest.mark.anyio
@pytest.mark.parametrize(
    "result_type,scope,value,scale",
    [
        ("percentage", "stage", "54", "%"),
        ("gpa", "award", "4.2", "0-5"),
        ("weighted_average", "cumulative", "87.26", None),
        ("arithmetic_average", "cumulative", "88.65", None),
    ],
)
async def test_original_result_types_survive_without_becoming_final_percentage(
    result_type, scope, value, scale
):
    result = await run(
        reading([fact(value=value, result_type=result_type, scope=scope, scale=scale), awarded()])
    )
    assert result.score == 66.67 and result.extracted_grade is None
    extracted = result.academic.facts[0].fact
    assert extracted.value == value and extracted.result_type == result_type


@pytest.mark.anyio
@pytest.mark.parametrize("status", ["in_progress", "unclear"])
async def test_incomplete_status_forces_review_without_discarding_supported_score(status):
    result = await run(
        reading(
            [
                fact(),
                fact("completion", status, "not_applicable", "unspecified", None, "Completed: No"),
            ]
        )
    )
    assert result.academic_requirement == "needs_review" and result.uncertainty
    assert result.score == 66.67
    assert result.extracted_grade is None


@pytest.mark.anyio
async def test_form_and_transcript_status_disagreement_requires_review():
    result = await run(
        reading(
            [
                awarded(),
                fact(
                    "completion",
                    "in_progress",
                    "not_applicable",
                    "unspecified",
                    None,
                    "Currently enrolled",
                ),
            ]
        )
    )
    assert result.academic_requirement == "needs_review"


@pytest.mark.anyio
async def test_unreadable_full_page_is_retried_with_crops_and_keeps_original_page():
    regions = []
    fallback = responder()

    def respond(request):
        user = json.loads(request.content)["messages"][-1]["content"]
        if isinstance(user, list):
            text = user[0]["text"]
            region = next(r for r in ("full", "top", "bottom") if f"Region: {r}." in text)
            regions.append(region)
            if region == "full":
                return reply(reading([], "unreadable", ["award average"]))
        return fallback(request)

    async with InferenceClient(SETTINGS, transport=httpx.MockTransport(respond)) as client:
        result = await AcademicImageWorkflow(client).evaluate(
            [SourceDocument("original", scanned_pdf(), 1)], CRITERIA
        )
    assert regions == ["full", "top", "bottom"]
    assert result.score == 66.67 and result.academic_requirement == "met"
    assert len(result.academic.facts) == 2  # Duplicate facts in overlapping crops are merged.
    assert {f.page for f in result.academic.facts} == {1}
    assert result.academic.facts[0].region == "top"


@pytest.mark.anyio
async def test_unreadable_page_does_not_create_a_score():
    result = await run(reading([], "unreadable", ["results"]))
    assert result.score is None and result.academic_requirement == "needs_review"
    assert len(result.academic.pages) == 3


@pytest.mark.anyio
async def test_non_academic_pages_are_not_sent_to_judge():
    calls = []
    result = await run(reading([], "other"), calls=calls)
    assert result.score is None and len(calls) == 1


@pytest.mark.anyio
async def test_non_academic_page_with_facts_is_rejected():
    result = await run(reading([fact()], "other"))
    assert result.score is None and result.uncertainty


@pytest.mark.anyio
async def test_invented_source_id_cannot_become_a_score():
    result = await run(judge_change=lambda r: r["judgements"][0].update(evidence=["made-up"]))
    assert result.score is None and result.academic_requirement == "needs_review"
    assert result.academic.facts  # Reading is preserved independently of scoring.


@pytest.mark.anyio
async def test_missing_or_oversized_source_never_calls_qwen():
    def unexpected(_):
        pytest.fail("Invalid sources must not call Qwen")

    async with InferenceClient(SETTINGS, transport=httpx.MockTransport(unexpected)) as client:
        agent = AcademicImageWorkflow(client)
        assert (await agent.evaluate([], CRITERIA)).score is None
        assert (await agent.evaluate([SourceDocument("long", b"PDF", 17)], CRITERIA)).score is None


@pytest.mark.anyio
async def test_opt_in_orchestrator_routes_only_academic_to_images():
    calls = []
    async with InferenceClient(
        SETTINGS, transport=httpx.MockTransport(responder(calls=calls))
    ) as client:
        result = await AssessmentWorkflow(client, academic_images=True).evaluate(
            {kind: [SourceDocument(kind, contents, 1)] for kind, contents in DOCUMENTS.items()},
            CRITERIA,
        )
    assert result["sections"][0]["academic"]["inputMode"] == "page-images-v1"
    assert result["overall"] == 66.67
    assert all("academic" not in s for s in result["sections"][1:])


@pytest.mark.anyio
async def test_developer_fake_preview_supports_image_mode_without_a_live_endpoint():
    async with InferenceClient(SETTINGS, transport=httpx.MockTransport(fake_response)) as client:
        result = await AssessmentWorkflow(client, academic_images=True).evaluate(
            {kind: [SourceDocument(kind, contents, 1)] for kind, contents in DOCUMENTS.items()},
            CRITERIA,
        )
    assert result["sections"][0]["academic"]["inputMode"] == "page-images-v1"
    assert result["extractedGrade"] == 74
    assert result["overall"] == 66.67 and not result["flags"]


def test_image_mode_and_prompts_change_job_fingerprint(monkeypatch, tmp_path):
    import shutil

    from app.assessments.flow import config
    from app.assessments.shared import rubrics

    root = tmp_path / "assessments"
    shutil.copytree(rubrics.ASSESSMENTS_ROOT, root)
    monkeypatch.setattr(rubrics, "ASSESSMENTS_ROOT", root)
    monkeypatch.setattr(config, "__file__", str(root / "flow/config.py"))
    old = workflow_fingerprint(academic_images=False)
    image = workflow_fingerprint(academic_images=True)
    assert old != image
    prompt = root / "academic/image-extract-v2.md"
    prompt.write_text(prompt.read_text() + "\nChanged instructions.\n")
    assert workflow_fingerprint(academic_images=True) != image
    assert workflow_fingerprint(academic_images=False) == old
    monkeypatch.setenv("ASSESSMENT_ACADEMIC_IMAGES", "true")
    assert academic_images_enabled()
    monkeypatch.setenv("ASSESSMENT_ACADEMIC_IMAGES", "maybe")
    with pytest.raises(ValueError):
        academic_images_enabled()


@pytest.mark.anyio
async def test_document_mode_is_bounded_and_does_not_expand_default_image_limits():
    from app.inference.routes import PROBE_IMAGE

    image = PROBE_IMAGE.read_bytes()
    async with InferenceClient(
        SETTINGS, transport=httpx.MockTransport(lambda _: reply({"ok": True}))
    ) as client:
        with pytest.raises(ValueError):
            await client.generate("Read", image_png=image, max_tokens=1536)
        with pytest.raises(ValueError):
            await client.generate("Read", document_mode=True)
        with pytest.raises(ValueError):
            await client.generate("Read", image_png=image, document_mode=True, max_tokens=1537)
        result = await client.generate(
            "Read", image_png=image, document_mode=True, max_tokens=1536, json_output=True
        )
        assert result.data == {"ok": True}


def test_conflicting_award_percentages_are_not_silently_selected():
    facts = [
        AcademicFact(
            id=str(i),
            document_id="source",
            document_type="transcript",
            page=1,
            region="full",
            fact=ImageFact.model_validate(fact(value=value)),
        )
        for i, value in enumerate(("62.5", "74"))
    ]
    assert final_percentage(facts) is None
    assert eligibility_notes(AcademicRecord(facts=facts))


@pytest.mark.anyio
async def test_judgement_outage_preserves_read_facts_without_fabricating_score():
    fallback = responder()

    def respond(request):
        user = json.loads(request.content)["messages"][-1]["content"]
        return httpx.Response(401) if isinstance(user, str) else fallback(request)

    async with InferenceClient(SETTINGS, transport=httpx.MockTransport(respond)) as client:
        result = await AcademicImageWorkflow(client).evaluate(
            [SourceDocument("original", scanned_pdf(), 1)], CRITERIA
        )
    assert result.score is None and result.academic.facts
    assert result.academic_requirement == "needs_review"


@pytest.mark.parametrize("value", ["NaN", "Infinity", "101", "-1", "62.5 percent"])
def test_invalid_numeric_percentage_is_rejected(value):
    with pytest.raises(ValueError):
        ImageFact.model_validate(fact(value=value))


@pytest.mark.anyio
async def test_same_numeric_result_with_different_precision_is_not_a_conflict():
    result = await run(reading([fact(value="62.5"), fact(value="62.50"), awarded()]))
    assert result.academic_requirement == "met" and result.extracted_grade == 62.5


def test_preview_requires_explicit_live_flag_and_refuses_file_overwrite(monkeypatch, tmp_path):
    from app.assessments.academic import preview

    monkeypatch.setattr(
        "sys.argv",
        [
            "preview",
            "--transcript",
            "t.pdf",
            "--criteria",
            "c.json",
            "--output",
            str(tmp_path / "new"),
        ],
    )
    with pytest.raises(SystemExit) as error:
        preview.main()
    assert error.value.code == 2 and not (tmp_path / "new").exists()
    target = tmp_path / "existing.json"
    target.write_text("preserve")
    with pytest.raises(FileExistsError):
        preview.save(target, {"replacement": True})
    assert target.read_text() == "preserve"


@pytest.mark.anyio
@pytest.mark.parametrize("failure", [httpx.Response(500), httpx.ReadTimeout("slow")])
async def test_one_failed_page_keeps_other_facts_and_requires_review(failure):
    fallback = responder()
    pages = 0

    def respond(request):
        nonlocal pages
        if isinstance(json.loads(request.content)["messages"][-1]["content"], list):
            pages += 1
            if pages == 2:
                if isinstance(failure, Exception):
                    raise failure
                return failure
        return fallback(request)

    documents = [SourceDocument("one", scanned_pdf(), 1), SourceDocument("two", scanned_pdf(), 1)]
    async with InferenceClient(SETTINGS, transport=httpx.MockTransport(respond)) as client:
        result = await AcademicImageWorkflow(client).evaluate(documents, CRITERIA)
    assert pages == 2  # A slow or failing server is not asked for extra crops.
    assert result.score == 66.67 and result.reading.pages_unread == 1
    assert result.academic_requirement == "needs_review"
    assert result.academic.pages[1].page_type == "unreadable"


@pytest.mark.anyio
async def test_a_malformed_full_page_reply_falls_back_to_crops():
    fallback = responder()
    regions = []

    def respond(request):
        user = json.loads(request.content)["messages"][-1]["content"]
        if isinstance(user, list):
            region = "full" if "Region: full." in user[0]["text"] else "crop"
            regions.append(region)
            if region == "full":
                return httpx.Response(200, json=completion("not json"))
        return fallback(request)

    async with InferenceClient(SETTINGS, transport=httpx.MockTransport(respond)) as client:
        result = await AcademicImageWorkflow(client).evaluate(
            [SourceDocument("scan", scanned_pdf(), 1)], CRITERIA
        )
    assert regions == ["full", "full", "crop", "crop"]
    assert result.score == 66.67 and result.academic_requirement == "met"
    assert result.reading.pages_unread == 0


@pytest.mark.parametrize(
    "item,course,reason",
    [
        # Invented wording that repeats the kinds of fault seen in the first live run.
        (
            dict(kind="qualification", value="MSc Robotics", quote="Programme Name: MSc Robotics"),
            "Robotics MSc",
            "course_applied_for",
        ),
        (
            dict(kind="qualification", value="BSc Robotics", quote="Award: BSc Robotics"),
            "Robotics MSc",
            None,
        ),
        # Without a postgraduate title the course may match the applicant's own degree.
        (dict(kind="subject", value="Robotics", quote="BSc Robotics"), "Robotics", None),
        (
            dict(kind="completion", value="in_progress", quote="Finish Date: 13 June 2025"),
            "Robotics MSc",
            "no_completion_status",
        ),
        (
            dict(kind="completion", value="awarded", quote="Award Date: 01 August 2025"),
            "Robotics MSc",
            None,
        ),
        (dict(kind="completion", value="in_progress", quote="No"), "Robotics MSc", None),
        (
            dict(kind="completion", value="in_progress", quote="Initial enrollment in 2017"),
            "Robotics MSc",
            "no_completion_status",
        ),
        (
            dict(kind="completion", value="in_progress", quote="Enrolled in the 4th year"),
            "Robotics MSc",
            None,
        ),
        (
            dict(
                kind="overall_result",
                result_type="not_applicable",
                value="not_applicable",
                quote="Page 4 of 4",
            ),
            "Robotics MSc",
            "definition",
        ),
        (dict(kind="completion", value="awarded", quote="\u6bd5\u4e1a"), "Robotics MSc", None),
        (
            dict(
                kind="overall_result",
                result_type="weighted_average",
                value="average of passed courses",
                quote="Average: the average of passed courses",
            ),
            "Robotics MSc",
            "definition",
        ),
        (
            dict(
                kind="overall_result",
                result_type="other",
                value="6.5",
                scale="IELTS band",
                quote="Overall Score: 6.5",
            ),
            "Robotics MSc",
            "language_test",
        ),
        (
            dict(kind="overall_result", result_type="gpa", value="3.7", quote="GPA 3.7"),
            "Robotics MSc",
            None,
        ),
    ],
)
def test_only_facts_outside_the_applicants_record_are_excluded(item, course, reason):
    assert exclusion_reason(item, course) == reason


@pytest.mark.anyio
async def test_bare_dates_no_longer_hide_a_confirmed_award():
    finish = fact(
        "completion", "in_progress", "not_applicable", "award", None, "Finish: 13/06/2025"
    )
    calls = []
    result = await run(reading([fact(), finish, awarded()]), calls=calls)
    assert result.academic_requirement == "met" and result.extracted_grade == 62.5
    assert result.academic.excluded_facts == 1 and "excluded" in result.uncertainty
    # The course applied for is not named to the page reader.
    prompt = json.dumps(calls[0]["messages"])
    assert CRITERIA.name not in prompt


@pytest.mark.anyio
async def test_a_grading_definition_does_not_cost_the_page_or_a_repair():
    definition = fact(value="average of passed courses", result_type="weighted_average")
    calls = []
    result = await run(reading([fact(), definition, awarded()]), calls=calls)
    assert result.score == 66.67 and len(calls) == 2


@pytest.mark.anyio
async def test_described_study_reaches_the_judge_separately_from_results():
    work = "Dissertation: applied regression to test forecast error"
    study = fact("applied_study", work, "not_applicable", "module", None, work)
    calls = []
    result = await run(reading([fact(), awarded(), study]), calls=calls)
    findings = json.loads(calls[-1]["messages"][-1]["content"].split("\n", 1)[1])
    assert result.score == 66.67
    assert [f["quote"] for f in findings["facts"] if f["kind"] == "applied_study"] == [work]


def test_an_application_form_page_keeps_its_qualification_and_loses_the_language_test():
    language = [
        fact("subject", "IELTS", "not_applicable", "unspecified", None, "Type of test: IELTS"),
        fact("overall_result", "6.5", "other", "unspecified", None, "Overall Score: 6.5"),
        fact("module_result", "6.0", "other", "module", None, "Writing: 6.0"),
    ]
    degree = fact("qualification", "BSc", "other", "award", None, "BSc Robotics")
    failed = fact(value="3", result_type="not_applicable", scope="year", quote="Not passed: 3")
    reply_data = reading([degree, fact(), failed, *language], "other")
    cleaned, excluded = clean_reading(reply_data, "Robotics MSc")
    assert excluded == 3 and cleaned["page_type"] == "academic"
    assert [item["kind"] for item in cleaned["facts"]] == [
        "qualification",
        "overall_result",
        "credit_summary",
    ]
    # Without a language test, the same label can be an academic result.
    overall = fact(quote="Overall Score: 62.5")
    assert clean_reading(reading([overall]), "Robotics MSc") == (reading([overall]), 0)


@pytest.mark.parametrize(
    "value,name",
    [
        ("2:1", "2:1"),
        ("Second Class Honours (Upper)", "2:1"),
        ("Upper Second Class", "2:1"),
        ("II(i)", "2:1"),
        ("Second Class Honours (Lower Division)", "2:2"),
        ("II(ii)", "2:2"),
        ("2.2", "2:2"),
        ("First Class Honours", "first"),
        ("Third", "third"),
        ("Second Class Honours", "second class honours"),
        ("Distinction", "distinction"),
    ],
)
def test_printed_forms_of_one_degree_class_share_a_name(value, name):
    assert same_class_name(value) == name


@pytest.mark.anyio
@pytest.mark.parametrize("form,requirement", [("2:1", "met"), ("2:2", "needs_review")])
async def test_only_different_degree_classes_conflict(form, requirement):
    printed = fact(value="Second Class Honours (Upper)", result_type="classification")
    result = await run(
        reading([awarded(), printed, fact(value=form, result_type="classification")])
    )
    assert result.academic_requirement == requirement
