"""Shared extraction and judgement mechanics for four dedicated specialists."""

import asyncio
import json
import subprocess
from collections.abc import Callable, Sequence
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

from langchain_core.prompts import ChatPromptTemplate
from pydantic import ValidationError

from app.assessments.shared.contracts import (
    CourseCriteria,
    Judgement,
    PageExtraction,
    SectionJudgement,
    SectionKey,
    SectionReading,
    SectionResult,
    SourceEvidence,
    extraction_schema,
    judgement_schema,
)
from app.assessments.shared.corrections import (
    TutorCorrection,
    correction_evidence,
    correction_facts,
    normalise,
    percentage,
    replaced_readings,
    with_correction_rules,
)
from app.assessments.shared.documents import SourceDocument
from app.assessments.shared.grades import mentions, prints, states_percentage
from app.assessments.shared.pdf_pages import MAX_PAGE_TEXT, MAX_SECTION_PAGES
from app.assessments.shared.pdf_preparation import decode_page, prepare_in_child
from app.assessments.shared.quotes import page_quote
from app.assessments.shared.rubrics import PROMPT_VERSION, agent_prompts, load_rubrics
from app.inference.call_log import call_source
from app.inference.client import (
    MAX_PROMPT_CHARACTERS,
    MAX_THINKING_TOKENS,
    InferenceClient,
    InferenceError,
)

ROOT = Path(__file__).parent
RUBRICS = load_rubrics()

# Requests the endpoint refused or never received are retried after these pauses
# (seconds). Timeouts are not retried because the GPU may already have done the work.
RETRY_DELAYS = (2.0, 5.0)
TRANSIENT_ERRORS = {"INFERENCE_BUSY", "INFERENCE_UNAVAILABLE"}
# Malformed or truncated output receives one repair request that states the problem.
REPAIRABLE_ERRORS = {"INFERENCE_INVALID_RESPONSE", "INFERENCE_INCOMPLETE_RESPONSE"}
REPAIR_ALLOWANCE = 400
# A page can fail alone for these reasons. Other errors mean the endpoint itself is
# unusable, so the section stops instead of trying every remaining page.
PAGE_ERRORS = REPAIRABLE_ERRORS | {"INFERENCE_TIMEOUT", "INFERENCE_HTTP_ERROR"}
MAX_UNREAD_PAGES = 2
SECTION_ERRORS = (
    InferenceError,
    OSError,
    ValueError,
    KeyError,
    TypeError,
    subprocess.SubprocessError,
)
# Characters of surrounding page text shown to the judge on each side of a quote.
CONTEXT_WINDOWS = (300, 150, 0)


class OutputRejected(ValueError):
    """A source or reply that breaks a workflow rule; the message is safe to show tutors."""


class GradeUnconfirmed(OutputRejected):
    """Only the overall percentage was refused; `usable` is the same reply without it."""

    def __init__(self, usable):
        super().__init__("The reported overall percentage could not be confirmed in the source.")
        self.usable = usable


GRADE_LEFT_BLANK = (
    "The AI's overall grade could not be confirmed in the document, so it was left blank. "
    "Check the grade in the original document."
)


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
    for attempt, delay in enumerate((*RETRY_DELAYS, None)):
        try:
            with call_source(retry=attempt > 0):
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
            with call_source(repair=attempt > 0):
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


def page_failed_alone(error: Exception) -> bool:
    """Whether the other pages are still worth reading after this failure."""
    return not isinstance(error, InferenceError) or error.code in PAGE_ERRORS


def failure_reason(error: Exception) -> str:
    """Explain a lost section without exposing model output or endpoint details."""
    if isinstance(error, OutputRejected):
        return str(error)
    if isinstance(error, InferenceError):
        return "The model is unavailable or returned an incomplete response."
    return "The source or model output could not be validated."


def judgement_options(client: InferenceClient, **options) -> dict:
    """Add the opt-in thinking allowance on top of a judgement's own output limit."""
    if getattr(getattr(client, "settings", None), "judgement_thinking", False):
        options["max_tokens"] = options.get("max_tokens", 1024) + MAX_THINKING_TOKENS
        options.update(thinking=True, thinking_token_budget=MAX_THINKING_TOKENS)
    return options


def section_score(key: SectionKey, judgements: list[Judgement]) -> float | None:
    """Apply the fixed rubric weights; an unresolved criterion leaves no score."""
    if any(item.level is None for item in judgements):
        return None
    return rounded(
        sum(Decimal(item.level) * RUBRICS[key][item.criterion]["weight"] / 3 for item in judgements)
    )


def reading_notes(reading: SectionReading) -> list[str]:
    notes = []
    if reading.pages_without_text:
        notes.append(
            f"{reading.pages_without_text} page(s) without embedded text were not assessed."
        )
    if reading.pages_unread:
        notes.append(f"{reading.pages_unread} page(s) could not be read by the model.")
    if reading.quotes_excluded:
        notes.append(
            f"{reading.quotes_excluded} extracted quote(s) did not match their page "
            "and were excluded."
        )
    if reading.quotes_omitted:
        notes.append(f"{reading.quotes_omitted} quote(s) did not fit the judgement context.")
    return notes


async def prepare_pages(documents: list[SourceDocument]):
    """Return readable (document, page, text, image) tuples and the count without text."""
    if not documents:
        raise OutputRejected("The required source document is missing.")
    if not 1 <= sum(doc.page_count for doc in documents) <= MAX_SECTION_PAGES:
        raise OutputRejected(f"The source exceeds the {MAX_SECTION_PAGES}-page section limit.")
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
                raise OutputRejected("A source page has more text than one page allows.")
            pages.append((doc.id, index, text, png))
    if not pages:
        raise OutputRejected("No source page has verifiable embedded text.")
    return pages, skipped


async def collect_evidence(
    client: InferenceClient,
    key: SectionKey,
    documents: list[SourceDocument],
    messages: Callable[[str], tuple],
) -> tuple[list[tuple], list[SourceEvidence], SectionReading]:
    """Read each page separately, keeping only what that page's text states.

    One unusable page is counted instead of discarding what the other pages supplied.
    """
    pages, skipped = await prepare_pages(documents)
    reading = SectionReading(pages=len(pages) + skipped, pages_without_text=skipped)
    evidence: list[SourceEvidence] = []
    for document_id, page, text, png in pages:
        system, user = messages(text)
        try:
            with call_source(stage="extract", section=key, document=document_id, page=page):
                extracted = await generate_validated(
                    client,
                    user.content,
                    PageExtraction.model_validate,
                    system_prompt=system.content,
                    image_png=png,
                    json_schema=extraction_schema(),
                )
        except (InferenceError, ValueError) as error:
            reading.pages_unread += 1
            if (
                not page_failed_alone(error)
                or reading.pages_unread > MAX_UNREAD_PAGES
                or reading.pages_unread == len(pages)
            ):
                raise
            continue
        quotes = dict.fromkeys(normalise(quote) for quote in extracted.quotes)
        claims = [page_quote(quote, text) for quote in quotes]
        # Exclude an unverifiable quote instead of discarding the section.
        reading.quotes_excluded += claims.count(None)
        for claim in dict.fromkeys(claim for claim in claims if claim is not None):
            evidence.append(
                SourceEvidence(
                    id=f"{key}-E{len(evidence) + 1}",
                    document_id=document_id,
                    page=page,
                    claim=claim,
                )
            )
    reading.quotes_kept = len(evidence)
    return pages, evidence, reading


def check_reported_grade(
    reported: SectionJudgement, pages, corrections: Sequence[TutorCorrection] = ()
) -> SectionJudgement:
    """Accept an overall percentage only when a source page or a tutor's correction states it."""
    grade = reported.extracted_grade
    if grade is None:
        return reported
    source = [page[2] for page in pages]
    # Only a correction that states a grade can confirm one or rule another out.
    graded = [item for item in corrections if percentage(item.value) is not None]
    if any(
        states_percentage(item.value, grade) or percentage(item.value) == grade for item in graded
    ):
        return reported
    if any(states_percentage(text, grade) for text in replaced_readings(graded)):
        raise OutputRejected("The reported overall percentage was corrected by a tutor.")
    if any(states_percentage(text, grade) for text in source):
        return reported
    printed = prints([*source, *(item.value for item in corrections)], grade)
    if not printed and any(mentions(item.reason, grade) for item in reported.judgements):
        # A level that relies on a number the source never prints cannot be scored.
        raise OutputRejected("The academic judgement relies on a grade the source does not print.")
    raise GradeUnconfirmed(reported.model_copy(update={"extracted_grade": None}))


def evidence_with_context(evidence: list[SourceEvidence], pages, window: int) -> list[dict]:
    """Show each verified quote with nearby page text instead of every full page."""
    text = {(doc, page): body for doc, page, body, _ in pages}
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
    return items


def no_evidence_reason(reading: SectionReading) -> str:
    return (
        "The AI's quotes could not be matched to the document's text, which may be unreadable. "
        "Check the original document."
        if reading.quotes_excluded
        else "No supported evidence was extracted from the source."
    )


def section_result(
    key: SectionKey,
    reported: SectionJudgement,
    evidence: list[SourceEvidence],
    reading: SectionReading,
    *,
    grade_unconfirmed: bool = False,
) -> SectionResult:
    """Score validated judgements in Python and attach only the evidence they cite."""
    score = section_score(key, reported.judgements)
    notes = [] if score is not None else ["One or more rubric judgements require tutor review."]
    if grade_unconfirmed:
        notes.append(GRADE_LEFT_BLANK)
    used_ids = {identity for item in reported.judgements for identity in item.evidence}
    return SectionResult(
        key=key,
        score=score,
        explanation="\n\n".join(item.reason for item in reported.judgements),
        uncertainty=" ".join([*notes, *reading_notes(reading)]),
        citations=[item for item in evidence if item.id in used_ids],
        judgements=reported.judgements,
        academic_requirement=reported.academic_requirement,
        extracted_grade=reported.extracted_grade if key == "academic" else None,
        grade_unconfirmed=grade_unconfirmed,
        reading=reading,
    )


def system_prompt(instructions: str, heading: str, stage: str) -> str:
    rules = (ROOT / f"prompts/{stage}-{PROMPT_VERSION}.md").read_text()
    text = f"## Specialist instructions\n\n{instructions.strip()}\n\n## {heading}\n\n{rules}"
    return template_literal(text)


class SectionWorkflow:
    def __init__(self, client: InferenceClient, key: SectionKey):
        self.client = client
        self.key = key
        instructions = agent_prompts()[key].read_text()
        self.extract_prompt = ChatPromptTemplate.from_messages(
            [
                ("system", system_prompt(instructions, "Extraction rules", "extract")),
                ("human", "Specialist {key}. Rubric and context:\n{context}\nPage text:\n{text}"),
            ]
        )
        self.judge_prompt = ChatPromptTemplate.from_messages(
            [
                ("system", system_prompt(instructions, "Judgement rules", "judge")),
                ("human", "Course context and rubric:\n{context}\nSource material:\n{sources}"),
            ]
        )

    async def evaluate(
        self,
        documents: list[SourceDocument],
        criteria: CourseCriteria,
        corrections: Sequence[TutorCorrection] = (),
    ) -> SectionResult:
        try:
            with call_source(agent=self.key):
                return await self._evaluate(
                    documents, criteria, [c for c in corrections if c.section == self.key]
                )
        except SECTION_ERRORS as error:
            return SectionResult(key=self.key, uncertainty=failure_reason(error))

    def _check_judgement(
        self, data: dict, evidence_ids: set[str], pages, corrections: list[TutorCorrection]
    ) -> SectionJudgement:
        reported = validate_judgements(self.key, data, evidence_ids)
        if self.key != "academic":
            return reported
        return check_reported_grade(reported, pages, corrections)

    def _judge_messages(
        self,
        context: str,
        evidence: list[SourceEvidence],
        pages,
        corrections: list[TutorCorrection],
    ) -> tuple[str, str]:
        for window in CONTEXT_WINDOWS:
            sources: dict = {"evidence": evidence_with_context(evidence, pages, window)}
            if corrections:
                sources["tutorCorrections"] = correction_facts(self.key, corrections)
            system, user = self.judge_prompt.format_messages(
                context=context, sources=json.dumps(sources)
            )
            rules = with_correction_rules(system.content, corrections)
            if len(rules) + len(user.content) + REPAIR_ALLOWANCE <= MAX_PROMPT_CHARACTERS:
                return rules, user.content
        raise OutputRejected("The evidence exceeds the judgement size limit.")

    async def _evaluate(
        self,
        documents: list[SourceDocument],
        criteria: CourseCriteria,
        corrections: list[TutorCorrection],
    ) -> SectionResult:
        context = json.dumps(
            {
                "course": criteria.name,
                "contextMode": "general",
                "capabilities": RUBRICS["capabilities"],
                "mandatoryRule": criteria.mandatory_rule,
                "criteria": RUBRICS[self.key],
            }
        )
        pages, evidence, reading = await collect_evidence(
            self.client,
            self.key,
            documents,
            lambda text: self.extract_prompt.format_messages(
                key=self.key, context=context, text=text
            ),
        )
        replaced = replaced_readings(corrections)
        evidence = [item for item in evidence if item.claim not in replaced]
        corrected = correction_evidence(self.key, corrections)
        if not evidence and not corrected:
            return SectionResult(
                key=self.key, uncertainty=no_evidence_reason(reading), reading=reading
            )
        system, user = self._judge_messages(context, evidence, pages, corrections)
        evidence_ids = [e.id for e in [*corrected, *evidence]]
        grade_unconfirmed = False
        try:
            with call_source(stage="judge"):
                reported = await generate_validated(
                    self.client,
                    user,
                    lambda data: self._check_judgement(data, set(evidence_ids), pages, corrections),
                    system_prompt=system,
                    json_schema=judgement_schema(
                        list(RUBRICS[self.key]), evidence_ids, self.key == "academic"
                    ),
                    **judgement_options(self.client),
                )
        except GradeUnconfirmed as error:
            # The repair request failed too, so lose the grade instead of the whole section.
            reported, grade_unconfirmed = error.usable, True
        return section_result(
            self.key,
            reported,
            [*corrected, *evidence],
            reading,
            grade_unconfirmed=grade_unconfirmed,
        )
