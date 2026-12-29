"""Opt-in image-reading academic graph; no embedded-text or substring gate."""

import asyncio
import base64
import json
import math
import subprocess
from collections.abc import Sequence
from decimal import Decimal
from pathlib import Path
from typing import TypedDict

from langchain_core.prompts import ChatPromptTemplate
from langgraph.graph import END, START, StateGraph
from langsmith import tracing_context

from app.assessments.academic.reading_filter import clean_reading, same_class_name
from app.assessments.academic.schemas import (
    AcademicFact,
    AcademicJudgement,
    AcademicRecord,
    PageReading,
    PageRecord,
)
from app.assessments.shared.contracts import (
    CourseCriteria,
    SectionReading,
    SectionResult,
    SourceEvidence,
    judgement_schema,
)
from app.assessments.shared.corrections import (
    TutorCorrection,
    correction_evidence,
    correction_facts,
    normalise,
    replaced_readings,
    with_correction_rules,
)
from app.assessments.shared.documents import SourceDocument
from app.assessments.shared.pdf_pages import MAX_SECTION_PAGES
from app.assessments.shared.pdf_preparation import prepare_in_child
from app.assessments.shared.specialist import (
    MAX_UNREAD_PAGES,
    REPAIRABLE_ERRORS,
    RUBRICS,
    OutputRejected,
    generate_validated,
    judgement_options,
    page_failed_alone,
    reading_notes,
    section_score,
    template_literal,
    validate_judgements,
)
from app.inference.call_log import call_source
from app.inference.client import MAX_PROMPT_CHARACTERS, InferenceClient, InferenceError

ROOT = Path(__file__).parent
# Page images are slow, and the other agents' requests share the same queue.
IMAGE_TIMEOUT_SECONDS = 1500


class AcademicState(TypedDict, total=False):
    transcript: list[SourceDocument]
    forms: list[SourceDocument]
    criteria: CourseCriteria
    corrections: list[TutorCorrection]
    images: list[dict]
    record: AcademicRecord
    reading: SectionReading
    result: SectionResult


def final_percentage(facts: list[AcademicFact]) -> float | None:
    """Project only an unambiguous explicitly final percentage, never a GPA or stage mark."""
    values = set()
    for source in facts:
        fact = source.fact
        if (fact.kind, fact.result_type, fact.scope) != ("overall_result", "percentage", "award"):
            continue
        if fact.scale is None or not any(s in fact.scale.lower() for s in ("%", "percent")):
            continue
        try:
            value = float(fact.value)
        except ValueError:
            continue
        if math.isfinite(value) and 0 <= value <= 100:
            values.add(value)
    return next(iter(values)) if len(values) == 1 else None


def eligibility_notes(record: AcademicRecord) -> list[str]:
    statuses = {f.fact.value for f in record.facts if f.fact.kind == "completion"}
    notes = []
    if statuses != {"awarded"}:
        notes.append(
            "Completion is incomplete, conflicting or not confirmed by the source readings."
        )
    for document, page in {(p.document_id, p.page) for p in record.pages}:
        readings = [p for p in record.pages if (p.document_id, p.page) == (document, page)]
        # Successful crop readings supersede a low-resolution full-page readability warning.
        relevant = [p for p in readings if p.region != "full"] or readings
        if any(p.page_type == "unreadable" or p.unreadable_fields for p in relevant):
            notes.append("An academic page or field remains unreadable after visual reading.")
            break
    results: dict[tuple[str, str], set[str]] = {}
    for source in record.facts:
        fact = source.fact
        if fact.kind == "overall_result" and fact.scope in {"award", "cumulative"}:
            value = fact.value
            if fact.result_type in {"percentage", "gpa", "weighted_average", "arithmetic_average"}:
                value = str(Decimal(value).normalize())
            elif fact.result_type == "classification":
                value = same_class_name(value)
            results.setdefault((fact.result_type, fact.scope), set()).add(value)
    if any(len(values) > 1 for values in results.values()):
        notes.append("Different overall results with the same type and scope need source review.")
    return notes


class AcademicImageWorkflow:
    def __init__(self, client: InferenceClient):
        self.client = client
        self.extract_prompt = ChatPromptTemplate.from_messages(
            [
                ("system", template_literal((ROOT / "image-extract-v2.md").read_text())),
                (
                    "human",
                    "Academic page image. Document type: {kind}. Region: {region}. "
                    # Naming the course applied for made Qwen report it as a fact.
                    "Read only what is visible.",
                ),
            ]
        )
        self.judge_prompt = ChatPromptTemplate.from_messages(
            [
                ("system", template_literal((ROOT / "image-judge-v1.md").read_text())),
                ("human", "Academic image findings:\n{findings}"),
            ]
        )
        graph = StateGraph(AcademicState)
        graph.add_node("prepare_images", self.prepare)
        graph.add_node("read_images", self.read)
        graph.add_node("judge_facts", self.judge)
        graph.add_edge(START, "prepare_images")
        graph.add_edge("prepare_images", "read_images")
        graph.add_edge("read_images", "judge_facts")
        graph.add_edge("judge_facts", END)
        self.graph = graph.compile()

    async def prepare(self, state: AcademicState) -> dict:
        images = []
        for kind, documents in [
            ("transcript", state["transcript"]),
            ("application_form", state["forms"]),
        ]:
            for document in documents:
                prepared = await asyncio.to_thread(
                    prepare_in_child, "app.assessments.academic.pdf_images", document.contents
                )
                if len(prepared) != document.page_count:
                    raise OutputRejected("The original academic page count could not be confirmed.")
                for page, image in enumerate(prepared, 1):
                    images.append(
                        {
                            "document": document.id,
                            "page": page,
                            "kind": kind,
                            "views": {
                                region: image["png" if region == "full" else region]
                                for region in ("full", "top", "bottom")
                            },
                        }
                    )
        return {"images": images}

    async def _read_view(self, page: dict, region: str, course: str) -> tuple[PageReading, int]:
        system, user = self.extract_prompt.format_messages(kind=page["kind"], region=region)

        def parse(data: dict) -> tuple[PageReading, int]:
            usable, excluded = clean_reading(data, course)
            return PageReading.model_validate(usable), excluded

        with call_source(
            stage="extract", document=page["document"], page=page["page"], region=region
        ):
            return await generate_validated(
                self.client,
                user.content,
                parse,
                system_prompt=system.content,
                image_png=base64.b64decode(page["views"][region], validate=True),
                document_mode=True,
                max_tokens=1536,
                json_schema=PageReading.model_json_schema(),
            )

    async def read(self, state: AcademicState) -> dict:
        """Read every page, recording a failed view as unreadable rather than losing the rest."""
        record = AcademicRecord()
        progress = SectionReading(pages=len(state["images"]))
        seen = set()
        for page in state["images"]:
            regions = ["full"]
            page_read = False
            failure = None
            while regions:
                region = regions.pop(0)
                try:
                    reading, excluded = await self._read_view(page, region, state["criteria"].name)
                    record.excluded_facts += excluded
                    page_read = True
                    needs_crops = reading.page_type == "unreadable" or bool(
                        reading.unreadable_fields
                    )
                except (InferenceError, ValueError) as error:
                    if not page_failed_alone(error):
                        raise
                    failure = error
                    reading = PageReading(page_type="unreadable", facts=[], unreadable_fields=[])
                    # Crops help with an over-long or malformed reply, not a slow server.
                    needs_crops = (
                        not isinstance(error, InferenceError) or error.code in REPAIRABLE_ERRORS
                    )
                record.pages.append(
                    PageRecord(
                        document_id=page["document"],
                        page=page["page"],
                        region=region,
                        page_type=reading.page_type,
                        unreadable_fields=reading.unreadable_fields,
                    )
                )
                if region == "full" and needs_crops:
                    regions.extend(["top", "bottom"])
                for fact in reading.facts:
                    key = (
                        page["document"],
                        page["page"],
                        fact.kind,
                        fact.value,
                        fact.result_type,
                        fact.scope,
                        fact.scale,
                    )
                    if key in seen:
                        continue
                    seen.add(key)
                    record.facts.append(
                        AcademicFact(
                            id=f"academic-E{len(record.facts) + 1}",
                            document_id=page["document"],
                            document_type=page["kind"],
                            page=page["page"],
                            region=region,
                            fact=fact,
                        )
                    )
            if not page_read:
                progress.pages_unread += 1
                if (
                    progress.pages_unread > MAX_UNREAD_PAGES
                    or progress.pages_unread == progress.pages
                ):
                    raise failure
        progress.quotes_kept = len(record.facts)
        record.eligibility_notes = eligibility_notes(record)
        return {"record": record, "reading": progress}

    async def judge(self, state: AcademicState) -> dict:
        try:
            return await self._judge(state)
        except (InferenceError, ValueError, KeyError, TypeError):
            # Keep readable facts even if scoring fails or Qwen becomes unavailable.
            return {
                "result": SectionResult(
                    key="academic",
                    academic=state["record"],
                    reading=state["reading"],
                    uncertainty="Academic facts were read; the judgement could not be validated.",
                )
            }

    async def _judge(self, state: AcademicState) -> dict:
        record = state["record"]
        corrections = state["corrections"]
        corrected = correction_evidence("academic", corrections)
        if corrections:
            # Drop readings the tutor replaced, so a settled conflict no longer blocks eligibility.
            replaced = replaced_readings(corrections)
            record = record.model_copy(
                update={
                    "facts": [f for f in record.facts if normalise(f.fact.quote) not in replaced]
                }
            )
            record.eligibility_notes = eligibility_notes(record)
        if not record.facts and not corrected:
            return {
                "result": SectionResult(
                    key="academic",
                    academic=record,
                    reading=state["reading"],
                    uncertainty="No readable academic facts were found in the page images.",
                )
            }
        findings = {
            "course": state["criteria"].name,
            "mandatoryRule": state["criteria"].mandatory_rule,
            "criteria": RUBRICS["academic"],
            "eligibilityNotes": record.eligibility_notes,
            "facts": [{"id": f.id, **f.fact.model_dump(exclude_none=True)} for f in record.facts],
        }
        if corrections:
            findings["tutorCorrections"] = correction_facts("academic", corrections)
        system, user = self.judge_prompt.format_messages(
            findings=json.dumps(findings, separators=(",", ":"))
        )
        rules = with_correction_rules(system.content, corrections)
        if len(rules) + len(user.content) + 400 > MAX_PROMPT_CHARACTERS:
            return {
                "result": SectionResult(
                    key="academic",
                    academic=record,
                    reading=state["reading"],
                    uncertainty="Academic facts exceed the judgement size limit.",
                )
            }
        ids = {item.id for item in [*corrected, *record.facts]}
        schema = judgement_schema(list(RUBRICS["academic"]), sorted(ids), True)
        del schema["properties"]["extracted_grade"]
        schema["required"].remove("extracted_grade")

        def parse(data):
            response = AcademicJudgement.model_validate(data)
            return validate_judgements("academic", response.model_dump(), ids)

        with call_source(stage="judge"):
            reported = await generate_validated(
                self.client,
                user.content,
                parse,
                system_prompt=rules,
                json_schema=schema,
                **judgement_options(self.client),
            )
        score = section_score("academic", reported.judgements)
        used = {identity for j in reported.judgements for identity in j.evidence}
        notes = [*record.eligibility_notes, *reading_notes(state["reading"])]
        if record.excluded_facts:
            notes.append(
                f"{record.excluded_facts} reading(s) about the course applied for, dates, "
                "grading definitions or language tests were excluded."
            )
        if score is None:
            notes.append("One or more academic rubric judgements require tutor review.")
        return {
            "result": SectionResult(
                key="academic",
                score=score,
                academic=record,
                reading=state["reading"],
                explanation="\n\n".join(j.reason for j in reported.judgements),
                uncertainty=" ".join(notes),
                judgements=reported.judgements,
                academic_requirement="needs_review"
                if record.eligibility_notes
                else reported.academic_requirement,
                extracted_grade=final_percentage(record.facts)
                if not record.eligibility_notes
                else None,
                citations=[
                    *(item for item in corrected if item.id in used),
                    *(
                        SourceEvidence(
                            id=f.id, document_id=f.document_id, page=f.page, claim=f.fact.quote
                        )
                        for f in record.facts
                        if f.id in used
                    ),
                ],
            )
        }

    async def evaluate(
        self,
        transcripts: list[SourceDocument],
        criteria: CourseCriteria,
        forms: list[SourceDocument] | None = None,
        corrections: Sequence[TutorCorrection] = (),
    ) -> SectionResult:
        forms = forms or []
        if not transcripts:
            return SectionResult(key="academic", uncertainty="The required transcript is missing.")
        if not 1 <= sum(d.page_count for d in [*transcripts, *forms]) <= MAX_SECTION_PAGES:
            return SectionResult(key="academic", uncertainty="Academic image page limit exceeded.")
        with tracing_context(enabled=False):
            try:
                async with asyncio.timeout(IMAGE_TIMEOUT_SECONDS):
                    with call_source(agent="academic", section="academic"):
                        state = await self.graph.ainvoke(
                            {
                                "transcript": transcripts,
                                "forms": forms,
                                "criteria": criteria,
                                "corrections": [c for c in corrections if c.section == "academic"],
                            }
                        )
                return state["result"]
            except InferenceError:
                reason = "Qwen is unavailable or returned an incomplete academic image response."
            except (
                OSError,
                ValueError,
                KeyError,
                TypeError,
                subprocess.SubprocessError,
                TimeoutError,
            ):
                reason = "The academic image source or model response could not be validated."
        return SectionResult(key="academic", uncertainty=reason)
