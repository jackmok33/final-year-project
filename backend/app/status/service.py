"""Read the assessment queue and work out whether a worker is taking jobs from it."""

from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select, union_all
from sqlalchemy.orm import Session, sessionmaker

from app.api import ApiError
from app.auth.permissions import active_account
from app.models import AssessmentJob, EnglishTestCheck
from app.status.schemas import AssessmentQueue
from app.transactions import read_transaction

# An idle worker looks for work every second.
PICKUP_LIMIT = timedelta(seconds=30)


def read_queue(sessions: sessionmaker[Session], subject: str) -> AssessmentQueue:
    now = datetime.now(UTC)
    with read_transaction(sessions) as session:
        if not active_account(session, subject).is_admin:
            raise ApiError(403, "ACCESS_DENIED", "Administrator access is required.")
        jobs = union_all(
            *(
                select(table.status, table.created_at, table.lease_until).where(
                    table.status.in_(("queued", "running"))
                )
                for table in (AssessmentJob, EnglishTestCheck)
            )
        ).subquery()
        waiting, running, oldest = session.execute(
            select(
                func.count().filter(jobs.c.status == "queued"),
                func.count().filter(jobs.c.status == "running", jobs.c.lease_until > now),
                func.min(jobs.c.created_at).filter(jobs.c.status == "queued"),
            )
        ).one()
        return AssessmentQueue(waiting=waiting, running=running, oldest_waiting_since=oldest)


def worker_state(queue: AssessmentQueue, model: str) -> str:
    if queue.running:
        return "working"
    if queue.waiting and model != "available":
        return "waiting for model"
    waited = queue.oldest_waiting_since and datetime.now(UTC) - queue.oldest_waiting_since
    return "not responding" if waited and waited > PICKUP_LIMIT else "idle"
