"""Service status shown to administrators."""

from datetime import datetime
from typing import Literal

from app.api import ApiModel


class Health(ApiModel):
    status: Literal["ok"] = "ok"


class AssessmentQueue(ApiModel):
    waiting: int
    running: int
    oldest_waiting_since: datetime | None


class ServiceStatus(ApiModel):
    """A reply at all means that the API and the database are working."""

    model: Literal["available", "unavailable", "not configured"]
    # A stopped worker leaves assessments waiting for ever, so say so plainly.
    worker: Literal["working", "idle", "waiting for model", "not responding"]
    queue: AssessmentQueue
