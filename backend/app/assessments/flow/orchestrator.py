"""Run the five specialists in parallel, score their findings and summarise them."""

import asyncio
import json
import re
from decimal import Decimal
from typing import Annotated, TypedDict

from langchain_core.prompts import ChatPromptTemplate
from langgraph.graph import END, START, StateGraph
from langsmith import tracing_context
from pydantic import ValidationError

from app.assessments.academic.workflow import AcademicImageWorkflow
from app.assessments.english_test.graph import EnglishTestWorkflow
from app.assessments.flow.config import academic_images_enabled, workflow_fingerprint
from app.assessments.flow.schemas import SummaryResponse, summary_schema
from app.assessments.shared.contracts import (
    SECTION_DOCUMENTS,
    SECTION_KEYS,
    CourseCriteria,
    SectionResult,
)
from app.assessments.shared.documents import SourceDocument
from app.assessments.shared.rubrics import summary_prompt
from app.assessments.shared.specialist import (
    RUBRICS,
    SectionWorkflow,
    generate_validated,
    rounded,
    template_literal,
)
from app.inference.client import InferenceClient, InferenceError


def merge_sections(
    current: dict[str, SectionResult] | None, update: dict[str, SectionResult] | None
) -> dict[str, SectionResult]:
    """Combine results written by specialists that run in the same graph step."""
    return {**(current or {}), **(update or {})}


class FlowState(TypedDict, total=False):
    documents: dict[str, list[SourceDocument]]
    criteria: CourseCriteria
    sections: Annotated[dict[str, SectionResult], merge_sections]
    english: dict
    flags: list[dict]
    overall: float | None
    recommendation: str
    rules: list[str]
    summary: str
    summary_evidence: list[str]


class AssessmentWorkflow:
    def __init__(self, client: InferenceClient, *, academic_images: bool | None = None):
        if client.settings.provider != "qwen":
            raise ValueError("The assessment workflow requires the configured Qwen endpoint.")
        self.client = client
        self.academic_images = (
            academic_images_enabled() if academic_images is None else academic_images
        )
        self.fingerprint = workflow_fingerprint(
            judgement_thinking=getattr(client.settings, "judgement_thinking", False),
            academic_images=self.academic_images,
        )
        self.english_agent = EnglishTestWorkflow(client)
        self.summary_prompt = ChatPromptTemplate.from_messages(
            [
                ("system", template_literal(summary_prompt().read_text())),
                ("human", "Validated findings:\n{findings}"),
            ]
        )
        graph = StateGraph(FlowState)

        def specialist_node(key):
            if key == "academic" and self.academic_images:
                image_agent = AcademicImageWorkflow(client)

                async def image_academic(state):
                    result = await image_agent.evaluate(
                        state["documents"].get("transcript", []),
                        state["criteria"],
                        state["documents"].get("application_form", []),
                    )
                    return {"sections": {"academic": result}}

                return image_academic
            agent = SectionWorkflow(client, key)

            async def evaluate(state):
                kind = SECTION_DOCUMENTS[key]
                documents = list(state["documents"].get(kind, []))
                if key == "academic" and documents:
                    documents.extend(state["documents"].get("application_form", []))
                result = await agent.evaluate(documents, state["criteria"])
                return {"sections": {key: result}}

            return evaluate

        # The specialists read separate documents, so they run in parallel and
        # scoring waits for all five before the summary is written.
        for key in SECTION_KEYS:
            graph.add_node(key, specialist_node(key))
            graph.add_edge(START, key)
        graph.add_node("english", self.english)
        graph.add_edge(START, "english")
        graph.add_node("score", self.score)
        graph.add_node("summary", self.summarise)
        graph.add_edge([*SECTION_KEYS, "english"], "score")
        graph.add_edge("score", "summary")
        graph.add_edge("summary", END)
        self.graph = graph.compile()

    async def english(self, state: FlowState) -> dict:
        documents = state["documents"].get("english_test", [])
        if not documents:
            return {"english": {"outcome": "needs_review", "reason": "missing_report"}}
        document = documents[0]
        try:
            result = await self.english_agent.evaluate(document.contents, document.page_count)
            return {
                "english": {
                    **result.model_dump(by_alias=True, mode="json"),
                    "documentId": document.id,
                    "page": 1,
                }
            }
        except (InferenceError, TimeoutError):
            return {"english": {"outcome": "needs_review", "reason": "unavailable"}}

    def score(self, state: FlowState) -> dict:
        criteria = state["criteria"]
        sections = state["sections"]
        required = [key for key, weight in criteria.weights.items() if weight > 0]
        complete = all(sections[key].score is not None for key in required)
        overall = (
            rounded(
                sum(
                    Decimal(str(sections[key].score)) * Decimal(str(criteria.weights[key])) / 100
                    for key in required
                )
            )
            if complete
            else None
        )
        flags = [
            {
                "code": f"{key.upper()}_NEEDS_REVIEW",
                "message": section.uncertainty,
                "critical": True,
            }
            for key in SECTION_KEYS
            if key in required and (section := sections[key]).score is None
        ]
        if sections["academic"].academic_requirement != "met":
            flags.append(
                {
                    "code": "ACADEMIC_REQUIREMENT",
                    "message": "The mandatory academic requirement requires tutor review.",
                    "critical": True,
                }
            )
        if state["english"].get("outcome") != "meets_requirement":
            flags.append(
                {
                    "code": "ENGLISH_REQUIREMENT",
                    "message": "English eligibility requires tutor review.",
                    "critical": True,
                }
            )
        if flags or overall is None:
            recommendation, rule = (
                "Further review",
                "Required evidence or eligibility needs review.",
            )
        elif any(
            abs(Decimal(str(overall)) - Decimal(str(threshold))) <= Decimal(str(criteria.margin))
            for threshold in (criteria.offer_from, criteria.reject_below)
        ):
            recommendation, rule = (
                "Further review",
                "The score lies within the saved review margin.",
            )
        elif overall >= criteria.offer_from:
            recommendation, rule = (
                "Offer",
                f"The score meets the saved offer threshold of {criteria.offer_from:g}.",
            )
        elif overall < criteria.reject_below:
            recommendation, rule = (
                "Reject",
                f"The score is below the saved rejection threshold of {criteria.reject_below:g}.",
            )
        else:
            recommendation, rule = "Further review", "The score lies between the saved thresholds."
        return {
            "overall": overall,
            "recommendation": recommendation,
            "rules": [rule],
            "flags": flags,
        }

    async def summarise(self, state: FlowState) -> dict:
        sections = state["sections"]
        evidence_ids = [e.id for key in SECTION_KEYS for e in sections[key].citations]
        narrative = ""
        summary_evidence = []
        flags = list(state["flags"])
        if evidence_ids:
            system, user = self.summary_prompt.format_messages(
                findings=json.dumps(
                    {key: sections[key].model_dump(by_alias=True) for key in SECTION_KEYS}
                )
            )

            def check(data: dict) -> SummaryResponse:
                response = SummaryResponse.model_validate(data)
                if not set(response.evidence) <= set(evidence_ids):
                    raise ValueError("the summary cites evidence ids that were not supplied")
                if re.search(r"\d", response.summary):
                    raise ValueError("the summary contains digits; describe results in words")
                return response

            try:
                response = await generate_validated(
                    self.client,
                    user.content,
                    check,
                    system_prompt=system.content,
                    json_schema=summary_schema(evidence_ids),
                )
                narrative = response.summary + "\n\n"
                summary_evidence = response.evidence
            except (InferenceError, ValidationError, ValueError):
                # The summary is qualitative, so its failure is shown but does not
                # change the score-based recommendation.
                flags.append(
                    {
                        "code": "SUMMARY_NEEDS_REVIEW",
                        "message": (
                            "The generated summary could not be validated. "
                            "Review the saved specialist findings."
                        ),
                        "critical": False,
                    }
                )
        total = (
            f"Overall score {state['overall']:.2f}/100."
            if state["overall"] is not None
            else "The overall score is unavailable because required evidence is incomplete."
        )
        return {
            "summary": narrative + total + " " + state["rules"][0],
            "summary_evidence": summary_evidence,
            "flags": flags,
            "recommendation": state["recommendation"],
        }

    async def evaluate(
        self, documents: dict[str, list[SourceDocument]], criteria: CourseCriteria
    ) -> dict:
        with tracing_context(enabled=False):
            async with asyncio.timeout(1200):
                state = await self.graph.ainvoke(
                    {"documents": documents, "criteria": criteria, "sections": {}}
                )
        return {
            "sections": [state["sections"][key].model_dump(by_alias=True) for key in SECTION_KEYS],
            "overall": state["overall"],
            "recommendation": state["recommendation"],
            "justification": {
                "summary": state["summary"],
                "rules": state["rules"],
                "citations": [
                    e.model_dump(by_alias=True)
                    for key in SECTION_KEYS
                    for e in state["sections"][key].citations
                    if e.id in state["summary_evidence"]
                ],
            },
            "flags": state["flags"],
            "extractedGrade": state["sections"]["academic"].extracted_grade,
            "englishEligibility": state["english"],
            "rubricVersion": RUBRICS["version"],
        }
