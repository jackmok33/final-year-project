"""Validated specialist judgements and persisted workflow inputs."""

from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from app.api import ApiModel, Score
from app.assessments.academic.schemas import AcademicRecord

SectionKey = Literal["academic", "cv", "statement", "references"]
SECTION_KEYS = ("academic", "cv", "statement", "references")
SECTION_DOCUMENTS = {
    "academic": "transcript",
    "cv": "cv",
    "statement": "statement",
    "references": "reference",
}


class CourseCriteria(ApiModel):
    id: str
    version: str
    name: str
    weights: dict[SectionKey, Score]
    reject_below: Score
    offer_from: Score
    margin: Score
    mandatory_rule: str

    @model_validator(mode="after")
    def valid_weights(self) -> Self:
        if not {"academic", "cv", "statement"}.issubset(self.weights):
            raise ValueError("The three core section weights are required.")
        if abs(sum(self.weights.values()) - 100) > 0.001 or self.reject_below >= self.offer_from:
            raise ValueError("Invalid course weights or thresholds.")
        return self


# One extracted quote, in characters. Also stated in prompts/extract-v2.md.
MAX_QUOTE_LENGTH = 160


class PageExtraction(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    quotes: Annotated[
        list[
            Annotated[
                str,
                StringConstraints(strip_whitespace=True, min_length=8, max_length=MAX_QUOTE_LENGTH),
            ]
        ],
        Field(max_length=4),
    ]


class Judgement(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    criterion: str
    level: Annotated[int, Field(ge=0, le=3)] | None
    evidence: Annotated[list[str], Field(max_length=4)]
    reason: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=240)]


class SectionJudgement(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    judgements: Annotated[list[Judgement], Field(min_length=3, max_length=3)]
    academic_requirement: Literal["met", "not_met", "needs_review"] = "needs_review"
    extracted_grade: Annotated[float, Field(ge=0, le=100)] | None = None


class SourceEvidence(ApiModel):
    id: str
    document_id: str
    page: int
    claim: str
    tutor_correction: bool = Field(default=False, exclude_if=lambda value: not value)


class SectionReading(ApiModel):
    """How completely the section's sources were read, so gaps are countable."""

    pages: int
    pages_without_text: int = 0
    pages_unread: int = 0
    quotes_kept: int = 0
    quotes_excluded: int = 0
    # Only the single-agent baseline drops quotes, when they exceed one judgement prompt.
    quotes_omitted: int = 0


class SectionResult(ApiModel):
    key: SectionKey
    score: Score | None = None
    explanation: str = ""
    uncertainty: str = ""
    citations: list[SourceEvidence] = Field(default_factory=list)
    judgements: list[Judgement] = Field(default_factory=list)
    academic_requirement: Literal["met", "not_met", "needs_review"] = "needs_review"
    extracted_grade: Score | None = None
    # The model reported an overall grade that the source does not clearly state.
    grade_unconfirmed: bool = Field(default=False, exclude_if=lambda value: not value)
    academic: AcademicRecord | None = Field(default=None, exclude_if=lambda value: value is None)
    reading: SectionReading | None = Field(default=None, exclude_if=lambda value: value is None)


def extraction_schema() -> dict:
    """Decoding constraint for one page extraction; PageExtraction still validates it."""
    return {
        "type": "object",
        "properties": {
            "quotes": {
                "type": "array",
                "items": {"type": "string", "minLength": 8, "maxLength": MAX_QUOTE_LENGTH},
                "maxItems": 4,
            }
        },
        "required": ["quotes"],
        "additionalProperties": False,
    }


def judgement_schema(criteria: list[str], evidence_ids: list[str], academic: bool) -> dict:
    """Decoding constraint for a section judgement; evidence precedes the reason and level."""
    item = {
        "type": "object",
        "properties": {
            "criterion": {"type": "string", "enum": criteria},
            "evidence": {
                "type": "array",
                "items": {"type": "string", "enum": evidence_ids},
                "maxItems": 4,
            },
            "reason": {"type": "string", "minLength": 1, "maxLength": 240},
            "level": {"anyOf": [{"type": "integer", "minimum": 0, "maximum": 3}, {"type": "null"}]},
        },
        "required": ["criterion", "evidence", "reason", "level"],
        "additionalProperties": False,
    }
    properties: dict = {
        "judgements": {
            "type": "array",
            "items": item,
            "minItems": len(criteria),
            "maxItems": len(criteria),
        }
    }
    if academic:
        properties["academic_requirement"] = {
            "type": "string",
            "enum": ["met", "not_met", "needs_review"],
        }
        properties["extracted_grade"] = {
            "anyOf": [{"type": "number", "minimum": 0, "maximum": 100}, {"type": "null"}]
        }
    return {
        "type": "object",
        "properties": properties,
        "required": list(properties),
        "additionalProperties": False,
    }
