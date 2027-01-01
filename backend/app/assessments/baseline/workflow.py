"""Single-agent baseline: one prompt reads every document and judges every section at once.

It exists to compare against the specialists, so it reuses their rules, rubrics, page
limits, quote checks and Python scoring. Only the division of work differs: this agent
carries all four sections' guidance and must fit all evidence into one judgement.
"""

import json
from collections import defaultdict

from langchain_core.prompts import ChatPromptTemplate

from app.assessments.shared.contracts import (
    SECTION_KEYS,
    CourseCriteria,
    SectionJudgement,
    SectionReading,
    SectionResult,
    SourceEvidence,
    judgement_schema,
)
from app.assessments.shared.documents import SourceDocument
from app.assessments.shared.pdf_pages import MAX_SECTION_PAGES
from app.assessments.shared.rubrics import agent_prompts, baseline_prompt
from app.assessments.shared.specialist import (
    CONTEXT_WINDOWS,
    REPAIR_ALLOWANCE,
    RUBRICS,
    SECTION_ERRORS,
    GradeUnconfirmed,
    OutputRejected,
    check_reported_grade,
    collect_evidence,
    evidence_with_context,
    failure_reason,
    generate_validated,
    judgement_options,
    no_evidence_reason,
    section_result,
    system_prompt,
    validate_judgements,
)
from app.inference.call_log import call_source
from app.inference.client import (
    MAX_COMBINED_OUTPUT_TOKENS,
    MAX_CONTEXT_TOKENS,
    MAX_PROMPT_CHARACTERS,
    InferenceClient,
)

# When every quote cannot fit even without context, keep the first few from each page,
# then the same number from each section so that no section loses all its evidence.
QUOTES_PER_PAGE = (3, 2, 1)
# A cautious estimate, because the client can count characters but not Qwen's tokens.
CHARACTERS_PER_TOKEN = 3
CONTEXT_MARGIN_TOKENS = 256


def combined_schema(keys: list[str], evidence_ids: list[str]) -> dict:
    """One judgements array per section, with the academic fields beside them."""
    properties = {
        key: judgement_schema(list(RUBRICS[key]), evidence_ids, False)["properties"]["judgements"]
        for key in keys
    }
    if "academic" in keys:
        academic = judgement_schema(list(RUBRICS["academic"]), evidence_ids, True)["properties"]
        for field in ("academic_requirement", "extracted_grade"):
            properties[field] = academic[field]
    return {
        "type": "object",
        "properties": properties,
        "required": list(properties),
        "additionalProperties": False,
    }


def first_quotes(
    evidence: list[SourceEvidence], per_page: int, per_section: int
) -> list[SourceEvidence]:
    pages: dict[tuple[str, int], int] = defaultdict(int)
    sections: dict[str, int] = defaultdict(int)
    kept = []
    for item in evidence:
        page, section = (item.document_id, item.page), item.id.split("-")[0]
        if pages[page] < per_page and sections[section] < per_section:
            pages[page] += 1
            sections[section] += 1
            kept.append(item)
    return kept


class SingleAgentWorkflow:
    def __init__(self, client: InferenceClient):
        self.client = client
        guidance = "\n\n".join(
            [
                baseline_prompt().read_text().strip(),
                *(
                    f"### {key}\n\n{path.read_text().strip()}"
                    for key, path in agent_prompts().items()
                ),
            ]
        )
        self.extract_prompt = ChatPromptTemplate.from_messages(
            [
                ("system", system_prompt(guidance, "Extraction rules", "extract")),
                ("human", "Document section: {key}. Rubric:\n{context}\nPage text:\n{text}"),
            ]
        )
        self.judge_prompt = ChatPromptTemplate.from_messages(
            [
                ("system", system_prompt(guidance, "Judgement rules", "judge")),
                ("human", "Course context and rubrics:\n{context}\nSource material:\n{sources}"),
            ]
        )

    async def evaluate(
        self, documents: dict[str, list[SourceDocument]], criteria: CourseCriteria
    ) -> dict[str, SectionResult]:
        with call_source(agent="single_agent"):
            return await self._evaluate(documents, criteria)

    @staticmethod
    def _context(criteria: CourseCriteria, keys) -> str:
        return json.dumps(
            {
                "course": criteria.name,
                "contextMode": "general",
                "capabilities": RUBRICS["capabilities"],
                "mandatoryRule": criteria.mandatory_rule,
                "criteria": {key: RUBRICS[key] for key in keys},
            },
            separators=(",", ":"),
        )

    async def _evaluate(
        self, documents: dict[str, list[SourceDocument]], criteria: CourseCriteria
    ) -> dict[str, SectionResult]:
        context = self._context(criteria, SECTION_KEYS)
        results: dict[str, SectionResult] = {}
        readings: dict[str, SectionReading] = {}
        pages: dict[str, list[tuple]] = {}
        evidence: list[SourceEvidence] = []
        for key in SECTION_KEYS:

            def messages(text, key=key):
                return self.extract_prompt.format_messages(key=key, context=context, text=text)

            try:
                section_pages, found, reading = await collect_evidence(
                    self.client, key, documents[key], messages
                )
            except SECTION_ERRORS as error:
                results[key] = SectionResult(key=key, uncertainty=failure_reason(error))
                continue
            if not found:
                results[key] = SectionResult(
                    key=key, uncertainty=no_evidence_reason(reading), reading=reading
                )
                continue
            pages[key], readings[key] = section_pages, reading
            evidence.extend(found)
        if pages:
            try:
                results |= await self._judge(criteria, pages, evidence, readings)
            except SECTION_ERRORS as error:
                # One reply covers every section, so a rejected reply loses all of them.
                results |= {
                    key: SectionResult(
                        key=key, uncertainty=failure_reason(error), reading=readings[key]
                    )
                    for key in pages
                }
        return results

    def _judge_messages(
        self, context: str, evidence: list[SourceEvidence], pages: list[tuple], max_tokens: int
    ):
        """Drop surrounding context first, then later quotes, to fit one bounded prompt."""
        budget = min(
            MAX_PROMPT_CHARACTERS,
            (MAX_CONTEXT_TOKENS - max_tokens - CONTEXT_MARGIN_TOKENS) * CHARACTERS_PER_TOKEN,
        )
        attempts = [
            *((evidence, window) for window in CONTEXT_WINDOWS),
            *((first_quotes(evidence, count, len(evidence)), 0) for count in QUOTES_PER_PAGE),
            *((first_quotes(evidence, 1, count), 0) for count in range(MAX_SECTION_PAGES, 0, -1)),
        ]
        for kept, window in attempts:
            items = evidence_with_context(kept, pages, window)
            if window == 0:
                items = [{k: v for k, v in item.items() if k != "context"} for item in items]
            system, user = self.judge_prompt.format_messages(
                context=context, sources=json.dumps({"evidence": items}, separators=(",", ":"))
            )
            if len(system.content) + len(user.content) + REPAIR_ALLOWANCE <= budget:
                return system, user, kept
        raise OutputRejected("The evidence exceeds the bounded judgement context.")

    async def _judge(self, criteria, pages, evidence, readings) -> dict[str, SectionResult]:
        keys = list(pages)
        all_pages = [page for key in keys for page in pages[key]]
        options = judgement_options(self.client, max_tokens=MAX_COMBINED_OUTPUT_TOKENS)
        system, user, kept = self._judge_messages(
            self._context(criteria, keys), evidence, all_pages, options["max_tokens"]
        )
        for key in keys:
            readings[key].quotes_omitted = sum(
                item.id.startswith(f"{key}-") for item in evidence
            ) - sum(item.id.startswith(f"{key}-") for item in kept)
        evidence_ids = [item.id for item in kept]

        def parse(data: dict) -> dict[str, SectionJudgement]:
            extra = {"academic_requirement", "extracted_grade"} if "academic" in keys else set()
            if set(data) - set(keys) - extra or set(keys) - set(data):
                raise OutputRejected("The model did not assess all required sections.")
            reported = {}
            for key in keys:
                section = {"judgements": data[key]}
                if key == "academic":
                    section |= {field: data[field] for field in extra if field in data}
                reported[key] = validate_judgements(key, section, set(evidence_ids))
            if "academic" in keys:
                try:
                    check_reported_grade(reported["academic"], pages["academic"])
                except GradeUnconfirmed as error:
                    raise GradeUnconfirmed({**reported, "academic": error.usable}) from None
            return reported

        grade_unconfirmed = False
        try:
            with call_source(stage="judge", section="all"):
                reported = await generate_validated(
                    self.client,
                    user.content,
                    parse,
                    system_prompt=system.content,
                    json_schema=combined_schema(keys, evidence_ids),
                    combined_judgement=True,
                    **options,
                )
        except GradeUnconfirmed as error:
            reported, grade_unconfirmed = error.usable, True
        return {
            key: section_result(
                key,
                reported[key],
                kept,
                readings[key],
                grade_unconfirmed=grade_unconfirmed and key == "academic",
            )
            for key in keys
        }
