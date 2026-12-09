"""Workflow version and the orchestrator's qualitative summary response."""

from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

FLOW_VERSION = "assessment-flow-v2"


class SummaryResponse(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    summary: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1600)]
    evidence: Annotated[list[str], Field(min_length=1, max_length=12)]


def summary_schema(evidence_ids: list[str]) -> dict:
    """Decoding constraint for the summary; SummaryResponse still validates it."""
    return {
        "type": "object",
        "properties": {
            "summary": {"type": "string", "minLength": 1, "maxLength": 1600},
            "evidence": {
                "type": "array",
                "items": {"type": "string", "enum": evidence_ids},
                "minItems": 1,
                "maxItems": 12,
            },
        },
        "required": ["summary", "evidence"],
        "additionalProperties": False,
    }
