"""PostgreSQL tests for the administrator's service status."""

from datetime import UTC, datetime, timedelta

import httpx
import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.models import EnglishTestCheck
from tests.document_fixtures import auth, sign_in_everyone
from tests.inference_fakes import SETTINGS, connect_qwen

pytestmark = pytest.mark.postgres
PATH = "/api/v1/service-status"


@pytest.fixture
def status(saved_document, db_engine, db_session, monkeypatch):
    sign_in_everyone(db_session)
    monkeypatch.setenv("DATABASE_URL", db_engine.url.render_as_string(hide_password=False))

    def read(transport=None):
        with TestClient(create_app(inference_transport=transport)) as client:
            assert client.get(PATH, headers=auth()).status_code == 403
            response = client.get(PATH, headers=auth("admin-a"))
            assert response.status_code == 200, response.text
            assert response.headers["cache-control"] == "private, no-store"
            return response.json()

    return read


served = httpx.MockTransport(lambda _: httpx.Response(200, json={"data": [{"id": SETTINGS.model}]}))


def queue_check(db_session, document, **values):
    db_session.add(
        EnglishTestCheck(
            application_id=document.application_id,
            requested_by="tutor-a",
            document_id=document.id,
            document_hash=document.sha256,
            prompt_version="test",
            model_version="test",
            rule_version="test",
            **values,
        )
    )
    db_session.commit()


def test_an_empty_queue_is_idle_and_a_missing_model_is_not_an_error(status):
    assert status() == {
        "model": "not configured",
        "worker": "idle",
        "queue": {"waiting": 0, "running": 0, "oldestWaitingSince": None},
    }


def test_a_job_nobody_picks_up_means_the_worker_is_not_responding(
    status, db_session, saved_document, monkeypatch
):
    waiting = datetime.now(UTC) - timedelta(minutes=5)
    queue_check(db_session, saved_document, status="queued", created_at=waiting)
    # Without a model the worker leaves the queue alone, so waiting says nothing about it.
    report = status()
    assert report["worker"] == "waiting for model" and report["queue"]["waiting"] == 1
    connect_qwen(monkeypatch)
    assert status(served)["worker"] == "not responding"


def test_a_running_job_means_the_worker_is_working(status, db_session, saved_document):
    lease = datetime.now(UTC) + timedelta(minutes=2)
    queue_check(db_session, saved_document, status="running", lease_until=lease)
    report = status()
    assert report["worker"] == "working" and report["queue"]["running"] == 1


def test_the_model_is_asked_whether_it_is_available(status, monkeypatch):
    connect_qwen(monkeypatch)
    assert status(served)["model"] == "available"

    def offline(_request):
        raise httpx.ConnectError("offline")

    assert status(httpx.MockTransport(offline))["model"] == "unavailable"
