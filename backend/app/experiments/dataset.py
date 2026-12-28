"""Load and validate an experiment dataset: course criteria plus one file per case.

A dataset may hold synthetic page text, which is committed, or point to PDF files in a
private folder, which must stay outside the repository.
"""

import hashlib
from dataclasses import dataclass
from pathlib import Path
from typing import Annotated, Literal, Self

from pydantic import Field, model_validator
from pypdfium2 import PdfDocument

from app.api import ApiModel
from app.assessments.shared.contracts import SECTION_KEYS, CourseCriteria, Judgement, SectionKey
from app.assessments.shared.documents import SourceDocument
from app.assessments.shared.specialist import RUBRICS, section_score
from app.experiments.pdf import text_pdf

DocumentType = Literal[
    "transcript", "application_form", "cv", "statement", "reference", "english_test"
]
Level = Annotated[int, Field(ge=0, le=3)] | None


class CaseDocument(ApiModel):
    type: DocumentType
    pages: list[list[str]] | None = None
    file: str | None = None

    @model_validator(mode="after")
    def one_source(self) -> Self:
        if (self.pages is None) == (self.file is None):
            raise ValueError("Give each document either page text or a PDF file.")
        return self


class Expected(ApiModel):
    """Author-written reference answers. Leave out anything that has not been judged."""

    recommendation: Literal["Offer", "Reject", "Further review"] | None = None
    academic_requirement: Literal["met", "not_met", "needs_review"] | None = None
    english_outcome: Literal["meets_requirement", "below_requirement", "needs_review"] | None = None
    # A null level means the evidence conflicts, so the workflow should not score it.
    # An absent section is not compared, because it has no source or no agreed answer.
    levels: dict[SectionKey, dict[str, Level]] = Field(default_factory=dict)

    @model_validator(mode="after")
    def complete_sections(self) -> Self:
        for key, levels in self.levels.items():
            if set(levels) != set(RUBRICS[key]):
                raise ValueError(f"Expected levels for {key} must cover its rubric criteria.")
        return self


class Case(ApiModel):
    id: Annotated[str, Field(pattern=r"^[a-z0-9][a-z0-9-]{0,59}$")]
    description: str
    documents: Annotated[list[CaseDocument], Field(min_length=1)]
    expected: Expected = Field(default_factory=Expected)


class DatasetInfo(ApiModel):
    name: str
    split: Literal["development", "held-out", "private"]
    synthetic: bool
    # Who wrote the expected answers and whether anyone has reviewed them.
    expectations: str
    criteria: CourseCriteria


@dataclass(frozen=True)
class Dataset:
    info: DatasetInfo
    cases: list[Case]
    sources: dict[str, dict[str, list[SourceDocument]]]
    sha256: str


def load_dataset(root: Path) -> Dataset:
    """Read every case and PDF first, so a mistake is found before any model call."""
    info = DatasetInfo.model_validate_json((root / "dataset.json").read_text())
    digest = hashlib.sha256(info.model_dump_json().encode())
    cases = []
    sources = {}
    for path in sorted((root / "cases").glob("*.json")):
        case = Case.model_validate_json(path.read_text())
        if case.id in sources:
            raise ValueError(f"Case id {case.id} is used twice.")
        digest.update(case.model_dump_json().encode())
        documents: dict[str, list[SourceDocument]] = {}
        for index, document in enumerate(case.documents, 1):
            contents = (
                text_pdf(document.pages)
                if document.pages is not None
                else (path.parent / document.file).expanduser().read_bytes()
            )
            digest.update(hashlib.sha256(contents).digest())
            with PdfDocument(contents) as pdf:
                pages = len(pdf)
            documents.setdefault(document.type, []).append(
                SourceDocument(f"{case.id}-{document.type}-{index}", contents, pages)
            )
        cases.append(case)
        sources[case.id] = documents
    if not cases:
        raise ValueError("The dataset has no cases.")
    return Dataset(info, cases, sources, digest.hexdigest())


def expected_section_scores(expected: Expected) -> dict[str, float | None]:
    """Apply the same fixed weights to the expected levels."""
    return {
        key: section_score(
            key,
            [
                Judgement(criterion=name, level=level, evidence=[], reason="expected")
                for name, level in expected.levels[key].items()
            ],
        )
        for key in SECTION_KEYS
        if key in expected.levels
    }


def describe_dataset(dataset: Dataset) -> dict:
    return {
        "name": dataset.info.name,
        "split": dataset.info.split,
        "synthetic": dataset.info.synthetic,
        "expectations": dataset.info.expectations,
        "cases": [case.id for case in dataset.cases],
        "sha256": dataset.sha256,
    }
