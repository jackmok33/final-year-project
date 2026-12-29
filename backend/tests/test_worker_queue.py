"""Tests for the worker's queue order, saving through an outage, and error logs."""

import asyncio
import logging

import pytest
from sqlalchemy.exc import OperationalError

from app.api import ApiError
from app.assessments.flow import worker
from app.assessments.shared import saving
from app.error_log import describe_error
from app.transactions import transaction

OFFLINE = ApiError(503, "DOCUMENT_STORAGE_UNAVAILABLE", "Database offline")


def test_english_checks_take_turns_with_full_assessments(monkeypatch):
    waiting = {"english": 2, "assessment": 3}
    done = []

    def take(kind):
        async def run(*_args, **_kwargs):
            if not waiting[kind]:
                return False
            waiting[kind] -= 1
            done.append(kind)
            return True

        return run

    monkeypatch.setattr(worker, "run_english_check", take("english"))
    monkeypatch.setattr(worker, "run_one", take("assessment"))
    monkeypatch.setattr(worker, "has_waiting", lambda _: any(waiting.values()))

    async def connected():
        return {}

    async def drain():
        while await worker.run_next(None, None, None, None, connected):
            pass

    asyncio.run(drain())
    assert done == ["english", "assessment", "english", "assessment", "assessment"]


def test_a_result_is_saved_after_a_short_database_outage(monkeypatch):
    monkeypatch.setattr(saving, "RETRY_DELAYS", (0, 0, 0))
    attempts = []

    def save():
        attempts.append(1)
        if len(attempts) < 3:
            raise OFFLINE

    asyncio.run(saving.save_outcome(save))
    assert len(attempts) == 3


def test_a_long_outage_is_reported(monkeypatch):
    monkeypatch.setattr(saving, "RETRY_DELAYS", (0, 0))

    def save():
        raise OFFLINE

    with pytest.raises(ApiError, match="Database offline"):
        asyncio.run(saving.save_outcome(save))


class FailingSessions:
    def begin(self):
        original = ValueError("Key (candidate)=(Private Person) already exists")
        original.sqlstate = "08006"
        raise OperationalError("SELECT 'Private Person'", {}, original)


def test_database_errors_are_logged_without_applicant_data(caplog):
    with caplog.at_level(logging.ERROR), pytest.raises(ApiError) as raised:
        with transaction(FailingSessions()):
            pass
    assert raised.value.status_code == 503
    assert "OperationalError, from ValueError, SQLSTATE 08006" in caplog.text
    assert "app/transactions.py" in caplog.text and "Private Person" not in caplog.text


def test_other_errors_are_described_without_their_message():
    assert describe_error(ValueError("Private Person")) == "ValueError"
    assert describe_error(ApiError(422, "CODE", "Private Person")) == "ApiError, code CODE"
