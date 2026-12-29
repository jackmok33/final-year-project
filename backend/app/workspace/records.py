"""Records returned by the read endpoints. Screens depend on these exact fields."""

from datetime import datetime
from typing import Any, Literal

from pydantic import ConfigDict
from pydantic.alias_generators import to_camel

from app.api import ApiModel
from app.documents.schemas import StoredDocumentType


class Record(ApiModel):
    # Built straight from database rows, whose extra columns are left out.
    model_config = ConfigDict(alias_generator=to_camel, extra="ignore", from_attributes=True)


class AccountRecord(Record):
    id: str
    name: str
    email: str
    roles: list[Literal["tutor", "admin"]]
    programme_ids: list[str]
    can_publish_criteria: bool
    active: bool
    pending: bool
    central_admin: bool
    created_at: datetime


class ProgrammeRecord(Record):
    id: str
    name: str
    code: str
    year: str
    department: str
    description: str
    created_by: str
    # Years with at least one applicant. The screen adds recent years without any.
    intake_years: list[str]


class CriteriaRecord(Record):
    id: str
    programme_id: str
    version: str
    created_at: datetime
    weights: dict[str, float]
    reject_below: float
    offer_from: float
    margin: float
    mandatory_rule: str


class CriteriaHistory(Record):
    rubrics: list[CriteriaRecord]
    active_id: str | None


class BatchRecord(Record):
    id: str
    programme_id: str
    intake_year: str
    filename: str
    source: Literal["zip", "existing"]
    uploaded_at: datetime
    # Position within the course and intake, oldest first.
    sequence: int


class DocumentRecord(Record):
    id: str
    application_id: str
    type: StoredDocumentType
    name: str
    size: int
    pages: int
    hash: str


class FlagSummary(Record):
    code: str
    message: str
    critical: bool


class RunSummary(Record):
    id: str
    rubric_id: str
    status: str
    overall: float | None
    recommendation: str
    flags: list[FlagSummary]


class DecisionSummary(Record):
    run_id: str
    outcome: str


class ApplicationSummary(Record):
    """One row of the applicant list: the latest result, without evidence or earlier runs."""

    id: str
    candidate: str
    programme_id: str
    intake_year: str
    batch_id: str | None
    submitted_at: datetime
    fixture: str | None
    document_types: list[StoredDocumentType]
    # At most one of each, so the same rules read a summary and a complete application.
    runs: list[RunSummary]
    decisions: list[DecisionSummary]


class ApplicationDetail(Record):
    # Holds saved review JSON, including the shapes of earlier versions.
    application: dict[str, Any]
    documents: list[DocumentRecord]
    rubrics: list[CriteriaRecord]
