"""Opt-in image-reading academic graph; no embedded-text or substring gate."""

import asyncio
import base64
import json
import math
import subprocess
from decimal import Decimal
from pathlib import Path
from typing import TypedDict

from langchain_core.prompts import ChatPromptTemplate
from langgraph.graph import END, START, StateGraph
from langsmith import tracing_context

from app.assessments.academic.schemas import (
    AcademicFact,
    AcademicJudgement,
    AcademicRecord,
    PageReading,
    PageRecord,
)
from app.assessments.shared.contracts import (
    CourseCriteria,
    SectionResult,
    SourceEvidence,
    judgement_schema,
)
from app.assessments.shared.documents import SourceDocument
from app.assessments.shared.pdf_pages import MAX_SECTION_PAGES
from app.assessments.shared.pdf_preparation import prepare_in_child
from app.assessments.shared.specialist import (
    RUBRICS,
    OutputRejected,
    generate_validated,
    rounded,
    template_literal,
    validate_judgements,
)
from app.inference.client import MAX_PROMPT_CHARACTERS, InferenceClient, InferenceError

ROOT = Path(__file__).parent


class AcademicState(TypedDict, total=False):
    transcript: list[SourceDocument]
    forms: list[SourceDocument]
    criteria: CourseCriteria
    images: list[dict]
    record: AcademicRecord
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
            results.setdefault((fact.result_type, fact.scope), set()).add(value)
    if any(len(values) > 1 for values in results.values()):
        notes.append("Different overall results with the same type and scope need source review.")
    return notes


class AcademicImageWorkflow:
    def __init__(self, client: InferenceClient):
        self.client = client
        self.extract_prompt = ChatPromptTemplate.from_messages(
            [
                ("system", template_literal((ROOT / "image-extract-v1.md").read_text())),
                (
                    "human",
                    "Academic page image. Document type: {kind}. Region: {region}. "
                    "Read only what is visible. The selected course is {course}.",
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

    async def read(self, state: AcademicState) -> dict:
        record = AcademicRecord()
        seen = set()
        for page in state["images"]:
            regions = ["full"]
            while regions:
                region = regions.pop(0)
                system, user = self.extract_prompt.format_messages(
                    kind=page["kind"], region=region, course=state["criteria"].name
                )
                reading = await generate_validated(
                    self.client,
                    user.content,
                    PageReading.model_validate,
                    system_prompt=system.content,
                    image_png=base64.b64decode(page["views"][region], validate=True),
                    document_mode=True,
                    max_tokens=1536,
                    json_schema=PageReading.model_json_schema(),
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
                if region == "full" and (
                    reading.page_type == "unreadable" or reading.unreadable_fields
                ):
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
        record.eligibility_notes = eligibility_notes(record)
        return {"record": record}

    async def judge(self, state: AcademicState) -> dict:
        try:
            return await self._judge(state)
        except (InferenceError, ValueError, KeyError, TypeError):
            # Keep readable facts even if scoring fails or Qwen becomes unavailable.
            return {
                "result": SectionResult(
                    key="academic",
                    academic=state["record"],
                    uncertainty="Academic facts were read; the judgement could not be validated.",
                )
            }

    async def _judge(self, state: AcademicState) -> dict:
        record = state["record"]
        if not record.facts:
            return {
                "result": SectionResult(
                    key="academic",
                    academic=record,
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
        system, user = self.judge_prompt.format_messages(
            findings=json.dumps(findings, separators=(",", ":"))
        )
        if len(system.content) + len(user.content) + 400 > MAX_PROMPT_CHARACTERS:
            return {
                "result": SectionResult(
                    key="academic",
                    academic=record,
                    uncertainty="Academic facts exceed this pilot's bounded judgement context.",
                )
            }
        ids = {f.id for f in record.facts}
        schema = judgement_schema(list(RUBRICS["academic"]), sorted(ids), True)
        del schema["properties"]["extracted_grade"]
        schema["required"].remove("extracted_grade")

        def parse(data):
            response = AcademicJudgement.model_validate(data)
            return validate_judgements("academic", response.model_dump(), ids)

        thinking = (
            {"thinking": True, "max_tokens": 2048, "thinking_token_budget": 1024}
            if self.client.settings.judgement_thinking
            else {}
        )
        reported = await generate_validated(
            self.client,
            user.content,
            parse,
            system_prompt=system.content,
            json_schema=schema,
            **thinking,
        )
        complete = all(j.level is not None for j in reported.judgements)
        score = (
            rounded(
                sum(
                    Decimal(j.level) * RUBRICS["academic"][j.criterion]["weight"] / 3
                    for j in reported.judgements
                )
            )
            if complete
            else None
        )
        used = {identity for j in reported.judgements for identity in j.evidence}
        notes = list(record.eligibility_notes)
        if not complete:
            notes.append("One or more academic rubric judgements require tutor review.")
        return {
            "result": SectionResult(
                key="academic",
                score=score,
                academic=record,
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
                    SourceEvidence(
                        id=f.id, document_id=f.document_id, page=f.page, claim=f.fact.quote
                    )
                    for f in record.facts
                    if f.id in used
                ],
            )
        }

    async def evaluate(
        self,
        transcripts: list[SourceDocument],
        criteria: CourseCriteria,
        forms: list[SourceDocument] | None = None,
    ) -> SectionResult:
        forms = forms or []
        if not transcripts:
            return SectionResult(key="academic", uncertainty="The required transcript is missing.")
        if not 1 <= sum(d.page_count for d in [*transcripts, *forms]) <= MAX_SECTION_PAGES:
            return SectionResult(key="academic", uncertainty="Academic image page limit exceeded.")
        with tracing_context(enabled=False):
            try:
                async with asyncio.timeout(900):
                    state = await self.graph.ainvoke(
                        {"transcript": transcripts, "forms": forms, "criteria": criteria}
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
