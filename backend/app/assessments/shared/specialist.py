"""Shared extraction and judgement mechanics for four dedicated specialists."""

import asyncio
import json
import re
import subprocess
import unicodedata
from collections.abc import Callable
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

from langchain_core.prompts import ChatPromptTemplate
from pydantic import ValidationError

from app.assessments.shared.contracts import (
    CourseCriteria,
    PageExtraction,
    SectionJudgement,
    SectionKey,
    SectionResult,
    SourceEvidence,
    extraction_schema,
    judgement_schema,
)
from app.assessments.shared.documents import SourceDocument
from app.assessments.shared.pdf_pages import MAX_PAGE_TEXT, MAX_SECTION_PAGES
from app.assessments.shared.pdf_preparation import decode_page, prepare_in_child
from app.assessments.shared.rubrics import PROMPT_VERSION, agent_prompts, load_rubrics
from app.inference.client import MAX_PROMPT_CHARACTERS, InferenceClient, InferenceError

ROOT = Path(__file__).parent
RUBRICS = load_rubrics()

# Requests the endpoint refused or never received are retried after these pauses
# (seconds). Timeouts are not retried because the GPU may already have done the work.
RETRY_DELAYS = (2.0, 5.0)
TRANSIENT_ERRORS = {"INFERENCE_BUSY", "INFERENCE_UNAVAILABLE"}
# Malformed or truncated output receives one repair request that states the problem.
REPAIRABLE_ERRORS = {"INFERENCE_INVALID_RESPONSE", "INFERENCE_INCOMPLETE_RESPONSE"}
REPAIR_ALLOWANCE = 400
# Characters of surrounding page text shown to the judge on each side of a quote.
CONTEXT_WINDOWS = (300, 150, 0)
PUNCTUATION = str.maketrans({"‘": "'", "’": "'", "“": '"', "”": '"', "–": "-", "—": "-"})


class OutputRejected(ValueError):
    """A source or reply that breaks a workflow rule; the message is safe to show tutors."""


def validate_judgements(key: SectionKey, data: dict, evidence_ids: set[str]) -> SectionJudgement:
    """Validate rubric/evidence references independently of any document-reading method."""
    reported = SectionJudgement.model_validate(data)
    criteria = [item.criterion for item in reported.judgements]
    if sorted(criteria) != sorted(RUBRICS[key]):
        raise OutputRejected("The model did not assess all required rubric criteria.")
    if any(
        not set(item.evidence) <= evidence_ids or (bool(item.level) and not item.evidence)
        for item in reported.judgements
    ):
        raise OutputRejected("A judgement cites missing or unsupported evidence.")
    return reported


def rounded(value: Decimal) -> float:
    return float(value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def normalise(text: str) -> str:
    """Compare quotes and pages without ligature, smart-quote or whitespace differences."""
    return " ".join(unicodedata.normalize("NFKC", text).translate(PUNCTUATION).split())


def template_literal(text: str) -> str:
    """Keep JSON examples in prompt files from being read as template variables."""
    return text.replace("{", "{{").replace("}", "}}")


def describe(error: Exception) -> str:
    if isinstance(error, ValidationError):
        problems = [
            ".".join(map(str, item["loc"])) + ": " + item["msg"] for item in error.errors()[:3]
        ]
        return "; ".join(problems)[:300]
    if isinstance(error, InferenceError):
        return "it was not one complete JSON object matching the required schema"
    return str(error)[:300]


async def generate_once(client: InferenceClient, prompt: str, **options):
    """Retry only transient endpoint failures; the client itself never retries."""
    for delay in (*RETRY_DELAYS, None):
        try:
            return await client.generate(prompt, json_output=True, **options)
        except InferenceError as error:
            if error.code not in TRANSIENT_ERRORS or delay is None:
                raise
            await asyncio.sleep(delay)


async def generate_validated(
    client: InferenceClient, prompt: str, parse: Callable[[dict], object], **options
):
    """Parse a reply, giving the model one chance to correct a rejected reply."""
    request = prompt
    for attempt in range(2):
        try:
            completion = await generate_once(client, request, **options)
            return parse(completion.data)
        except InferenceError as error:
            if error.code not in REPAIRABLE_ERRORS or attempt:
                raise
            problem = describe(error)
        except ValueError as error:
            if attempt:
                raise
            problem = describe(error)
        request = (
            f"{prompt}\n\nYour previous reply was rejected: {problem}. "
            "Return one corrected JSON object."
        )


class SectionWorkflow:
    def __init__(self, client: InferenceClient, key: SectionKey):
        self.client = client
        self.key = key
        instructions = agent_prompts()[key].read_text()
        self.extract_prompt = ChatPromptTemplate.from_messages(
            [
                ("system", self._system(instructions, "Extraction rules", "extract")),
                ("human", "Specialist {key}. Rubric and context:\n{context}\nPage text:\n{text}"),
            ]
        )
        self.judge_prompt = ChatPromptTemplate.from_messages(
            [
                ("system", self._system(instructions, "Judgement rules", "judge")),
                ("human", "Course context and rubric:\n{context}\nSource material:\n{sources}"),
            ]
        )

    @staticmethod
    def _system(instructions: str, heading: str, stage: str) -> str:
        rules = (ROOT / f"prompts/{stage}-{PROMPT_VERSION}.md").read_text()
        text = f"## Specialist instructions\n\n{instructions.strip()}\n\n## {heading}\n\n{rules}"
        return template_literal(text)

    def review(self, reason: str) -> SectionResult:
        return SectionResult(key=self.key, uncertainty=reason)

    async def evaluate(
        self, documents: list[SourceDocument], criteria: CourseCriteria
    ) -> SectionResult:
        if not documents:
            return self.review("The required source document is missing.")
        if not 1 <= sum(doc.page_count for doc in documents) <= MAX_SECTION_PAGES:
            return self.review(
                f"The source exceeds this pilot's {MAX_SECTION_PAGES}-page section limit."
            )
        try:
            return await self._evaluate(documents, criteria)
        except OutputRejected as error:
            return self.review(str(error))
        except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError):
            return self.review("The source or model output could not be validated.")
        except InferenceError:
            return self.review("The model is unavailable or returned an incomplete response.")

    async def _prepare(self, documents: list[SourceDocument]):
        pages = []
        skipped = 0
        for doc in documents:
            prepared = await asyncio.to_thread(
                prepare_in_child, "app.assessments.shared.pdf_pages", doc.contents
            )
            if len(prepared) != doc.page_count:
                raise OutputRejected("The source page count could not be confirmed.")
            for index, page in enumerate(prepared, 1):
                text, png = decode_page(page)
                text = normalise(text)
                if not text:
                    # Scans and signature pages cannot supply verifiable quotes.
                    skipped += 1
                    continue
                if len(text) > MAX_PAGE_TEXT:
                    raise OutputRejected(
                        "A source page exceeds this pilot's per-page text context limit."
                    )
                pages.append((doc.id, index, text, png))
        if not pages:
            raise OutputRejected("No source page has verifiable embedded text.")
        return pages, skipped

    def _check_judgement(self, data: dict, evidence_ids: set[str], pages) -> SectionJudgement:
        reported = validate_judgements(self.key, data, evidence_ids)
        if self.key == "academic" and reported.extracted_grade is not None:
            grade = f"{reported.extracted_grade:g}"
            if not any(
                re.search(
                    rf"(?<![\d.]){re.escape(grade)}(?:\.0+)?\s*(?:%|percent\b)", page[2], re.I
                )
                for page in pages
            ):
                raise OutputRejected(
                    "The reported overall percentage could not be confirmed in the source."
                )
        return reported

    def _judge_messages(self, context: str, evidence: list[SourceEvidence], pages):
        """Show each verified quote with nearby page text instead of every full page."""
        text = {(doc, page): body for doc, page, body, _ in pages}
        for window in CONTEXT_WINDOWS:
            items = []
            for item in evidence:
                body = text[(item.document_id, item.page)]
                start = body.index(item.claim)
                items.append(
                    {
                        "id": item.id,
                        "document": item.document_id,
                        "page": item.page,
                        "quote": item.claim,
                        "context": body[max(0, start - window) : start + len(item.claim) + window],
                    }
                )
            system, user = self.judge_prompt.format_messages(
                context=context, sources=json.dumps({"evidence": items})
            )
            if len(system.content) + len(user.content) + REPAIR_ALLOWANCE <= MAX_PROMPT_CHARACTERS:
                return system, user
        raise OutputRejected("The evidence exceeds the bounded judgement context.")

    async def _evaluate(
        self, documents: list[SourceDocument], criteria: CourseCriteria
    ) -> SectionResult:
        pages, skipped = await self._prepare(documents)
        context = json.dumps(
            {
                "course": criteria.name,
                "contextMode": "general",
                "capabilities": RUBRICS["capabilities"],
                "mandatoryRule": criteria.mandatory_rule,
                "criteria": RUBRICS[self.key],
            }
        )
        evidence: list[SourceEvidence] = []
        dropped = 0
        for document_id, page, text, png in pages:
            system, user = self.extract_prompt.format_messages(
                key=self.key, context=context, text=text
            )
            extracted = await generate_validated(
                self.client,
                user.content,
                PageExtraction.model_validate,
                system_prompt=system.content,
                image_png=png,
                json_schema=extraction_schema(),
            )
            for quote in dict.fromkeys(normalise(quote) for quote in extracted.quotes):
                if len(quote) < 8 or quote not in text:
                    # Exclude an unverifiable quote instead of discarding the section.
                    dropped += 1
                    continue
                evidence.append(
                    SourceEvidence(
                        id=f"{self.key}-E{len(evidence) + 1}",
                        document_id=document_id,
                        page=page,
                        claim=quote,
                    )
                )
        if not evidence:
            return self.review(
                "Extracted quotes could not be matched to their source pages."
                if dropped
                else "No supported evidence was extracted from the source."
            )
        system, user = self._judge_messages(context, evidence, pages)
        evidence_ids = [e.id for e in evidence]
        thinking_options = (
            {"thinking": True, "max_tokens": 2048, "thinking_token_budget": 1024}
            if getattr(getattr(self.client, "settings", None), "judgement_thinking", False)
            else {}
        )
        reported = await generate_validated(
            self.client,
            user.content,
            lambda data: self._check_judgement(data, set(evidence_ids), pages),
            system_prompt=system.content,
            json_schema=judgement_schema(
                list(RUBRICS[self.key]), evidence_ids, self.key == "academic"
            ),
            **thinking_options,
        )
        complete = all(item.level is not None for item in reported.judgements)
        score = (
            rounded(
                sum(
                    Decimal(item.level) * RUBRICS[self.key][item.criterion]["weight"] / 3
                    for item in reported.judgements
                )
            )
            if complete
            else None
        )
        notes = [] if complete else ["One or more rubric judgements require tutor review."]
        if skipped:
            notes.append(f"{skipped} page(s) without embedded text were not assessed.")
        if dropped:
            notes.append(
                f"{dropped} extracted quote(s) did not match their page and were excluded."
            )
        used_ids = {identity for item in reported.judgements for identity in item.evidence}
        return SectionResult(
            key=self.key,
            score=score,
            explanation="\n\n".join(item.reason for item in reported.judgements),
            uncertainty=" ".join(notes),
            citations=[e for e in evidence if e.id in used_ids],
            judgements=reported.judgements,
            academic_requirement=reported.academic_requirement,
            extracted_grade=reported.extracted_grade if self.key == "academic" else None,
        )
