"""Bounded visual academic facts, with source attribution supplied by Python."""

import math
from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from app.api import ApiModel

ShortText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)]
FactKind = Literal[
    "qualification",
    "subject",
    "completion",
    "overall_result",
    "module_result",
    "grading_scale",
    "credit_summary",
    # Without this the judge sees only titles, so no applicant can show applied study.
    "applied_study",
]
ResultType = Literal[
    "percentage",
    "gpa",
    "classification",
    "weighted_average",
    "arithmetic_average",
    "other",
    "not_applicable",
]
Scope = Literal["award", "cumulative", "year", "stage", "module", "unspecified"]


class ImageFact(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    kind: FactKind
    value: ShortText
    result_type: ResultType
    scope: Scope
    scale: ShortText | None
    quote: ShortText

    @model_validator(mode="after")
    def valid_fact(self) -> Self:
        if self.kind == "completion" and self.value not in {"awarded", "in_progress", "unclear"}:
            raise ValueError("Completion must be awarded, in_progress or unclear.")
        if self.kind == "overall_result" and self.scope == "module":
            raise ValueError("A module result cannot be an overall result.")
        if self.kind == "module_result" and self.scope != "module":
            raise ValueError("Module results must keep module scope.")
        if self.kind == "overall_result" and self.result_type in {
            "percentage",
            "gpa",
            "weighted_average",
            "arithmetic_average",
        }:
            try:
                number = float(self.value)
            except ValueError:
                raise ValueError("A numeric overall result needs a numeric value.") from None
            if not math.isfinite(number) or number < 0:
                raise ValueError("A numeric result must be finite and nonnegative.")
            if self.result_type == "percentage" and number > 100:
                raise ValueError("An overall percentage must be between zero and one hundred.")
        return self


class PageReading(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    page_type: Literal["academic", "other", "unreadable"]
    facts: Annotated[list[ImageFact], Field(max_length=8)]
    unreadable_fields: Annotated[list[ShortText], Field(max_length=4)]

    @model_validator(mode="after")
    def academic_facts_only(self) -> Self:
        if self.page_type != "academic" and self.facts:
            raise ValueError("Only academic pages may supply academic facts.")
        return self


class AcademicFact(ApiModel):
    id: str
    document_id: str
    page: int = Field(ge=1)
    document_type: Literal["transcript", "application_form"]
    region: Literal["full", "top", "bottom"]
    fact: ImageFact


class PageRecord(ApiModel):
    document_id: str
    page: int = Field(ge=1)
    region: Literal["full", "top", "bottom"]
    page_type: Literal["academic", "other", "unreadable"]
    unreadable_fields: list[str]


class AcademicRecord(ApiModel):
    input_mode: Literal["page-images-v1"] = "page-images-v1"
    facts: list[AcademicFact] = Field(default_factory=list)
    pages: list[PageRecord] = Field(default_factory=list)
    eligibility_notes: list[str] = Field(default_factory=list)
    # Readings that describe the course applied for, a grading legend or a language test.
    excluded_facts: int = 0


class AcademicJudgement(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    # The shared judgement validator checks each item's types and rubric/evidence keys.
    judgements: Annotated[list[dict], Field(min_length=3, max_length=3)]
    academic_requirement: Literal["met", "not_met", "needs_review"]
