"""PostgreSQL tests for the read endpoints: contents, ownership, cost and concurrent saves."""

import copy
import threading
import time

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event, text

from app.auth.permissions import owned_application
from app.db import session_factory
from app.main import create_app
from app.models import Application
from app.seed import seed_demo
from tests.document_fixtures import auth, make_pdf, sign_in_everyone
from tests.postgres.test_workspace_api import course, submit

pytestmark = pytest.mark.postgres

RUN = {
    "id": "run-1",
    "rubricId": "rubric-1",
    "status": "awaiting review",
    "overall": 71.5,
    "recommendation": "Offer",
    "flags": [{"code": "CHECK", "message": "Check this.", "critical": False}],
    "sections": [{"key": "cv", "explanation": "Long evidence"}],
    "justification": {"summary": "Long evidence", "citations": [], "rules": []},
    "provenance": {"model": "test"},
}


@pytest.fixture
def client(db_engine, db_session, monkeypatch):
    seed_demo(db_session)
    db_session.commit()
    sign_in_everyone(db_session)
    monkeypatch.setenv("DATABASE_URL", db_engine.url.render_as_string(hide_password=False))
    with TestClient(create_app()) as client:
        yield client


def save_runs(db_session, application_id, runs, decisions=()):
    row = db_session.get(Application, application_id, populate_existing=True)
    row.review_state = {"runs": list(runs), "corrections": [], "decisions": list(decisions)}
    db_session.commit()


def test_the_list_has_only_the_latest_result_and_the_detail_has_everything(client, db_session):
    programme = course(client)
    identity = submit(client, programme).json()["id"]
    path = f"/api/v1/programmes/{programme}/applications"
    empty = client.get(path, headers=auth()).json()[0]
    assert empty["runs"] == empty["decisions"] == [] and empty["documentTypes"] == ["cv"]
    decision = {"id": "d", "runId": "run-2", "outcome": "Reject", "reason": "Private reason"}
    runs = [RUN, {**copy.deepcopy(RUN), "id": "run-2", "overall": 40}]
    save_runs(db_session, identity, runs, [decision])
    response = client.get(path, headers=auth())
    assert response.headers["cache-control"] == "private, no-store"
    row = response.json()[0]
    assert [run["id"] for run in row["runs"]] == ["run-2"] and row["runs"][0]["overall"] == 40
    assert row["runs"][0]["flags"] == RUN["flags"]
    assert row["decisions"] == [{"runId": "run-2", "outcome": "Reject"}]
    assert "Long evidence" not in response.text and "Private reason" not in response.text
    detail = client.get(f"/api/v1/applications/{identity}", headers=auth()).json()
    assert detail["application"]["runs"] == runs
    assert detail["application"]["decisions"] == [decision]
    assert detail["application"]["documentIds"] == [d["id"] for d in detail["documents"]]
    assert [rubric["programmeId"] for rubric in detail["rubrics"]] == [programme]


def test_batches_are_numbered_within_their_intake(client):
    programme = course(client)
    first = submit(client, programme).json()["batchId"]
    listed = client.get(f"/api/v1/programmes/{programme}/batches", headers=auth()).json()
    assert [(b["id"], b["sequence"], b["source"]) for b in listed] == [(first, 1, "existing")]
    assert client.get(f"/api/v1/batches/{first}", headers=auth()).json() == listed[0]
    programmes = client.get("/api/v1/programmes", headers=auth()).json()
    assert programmes[0]["intakeYears"] == [listed[0]["intakeYear"]]


def test_records_are_readable_only_by_their_owner(client):
    programme = course(client)
    created = submit(client, programme).json()
    paths = [
        f"/api/v1/programmes/{programme}/criteria",
        f"/api/v1/programmes/{programme}/batches",
        f"/api/v1/programmes/{programme}/applications",
        f"/api/v1/batches/{created['batchId']}",
        f"/api/v1/applications/{created['id']}",
    ]
    for path in paths:
        assert client.get(path, headers=auth()).status_code == 200, path
        assert client.get(path, headers=auth("tutor-b")).status_code == 404, path
        assert client.get(path, headers=auth("admin-a")).status_code == 403, path
        assert client.get(path).status_code == 401, path
    assert client.get("/api/v1/accounts", headers=auth()).status_code == 403
    accounts = client.get("/api/v1/accounts", headers=auth("admin-a")).json()
    owner = next(a for a in accounts if a["id"] == "tutor-a")
    assert owner["programmeIds"] == [programme] and "password" not in str(accounts).lower()


def test_a_longer_list_needs_no_more_queries(client, db_engine):
    programme = course(client)
    path = f"/api/v1/programmes/{programme}/applications"

    def queries():
        statements = []
        engine = client.app.state.document_database

        def record(_connection, _cursor, statement, *_):
            statements.append(statement)

        event.listen(engine, "before_cursor_execute", record)
        try:
            assert client.get(path, headers=auth()).status_code == 200
        finally:
            event.remove(engine, "before_cursor_execute", record)
        assert not any("FOR SHARE" in s or "FOR UPDATE" in s for s in statements)
        return len(statements)

    submit(client, programme)
    one = queries()
    for _ in range(3):
        submit(client, programme)
    assert queries() == one


def test_a_save_that_waited_keeps_the_change_it_waited_for(client, db_engine, db_session):
    """The worker saving a score must not overwrite a decision made at the same moment."""
    identity = submit(client, course(client)).json()["id"]
    sessions, seen = session_factory(db_engine), []

    def waiting_save():
        with sessions.begin() as session:
            session.execute(text("SET LOCAL lock_timeout = '5s'"))
            seen.append(owned_application(session, "tutor-a", identity, write=True).review_state)

    row = db_session.get(Application, identity, with_for_update=True)
    row.review_state = {"runs": [RUN], "corrections": [], "decisions": []}
    db_session.flush()
    thread = threading.Thread(target=waiting_save)
    thread.start()
    time.sleep(0.5)
    db_session.commit()
    thread.join()
    assert seen[0]["runs"] == [RUN]


def test_reads_do_not_wait_for_a_save_in_progress(client, db_session):
    created = submit(client, course(client)).json()
    row = db_session.get(Application, created["id"], with_for_update=True)
    started = time.monotonic()
    path = f"/api/v1/applications/{created['id']}"
    detail = client.get(path, headers=auth()).json()
    document = client.get("/api/v1/documents/" + detail["documents"][0]["id"], headers=auth())
    assert document.content == make_pdf() and row.id == created["id"]
    assert time.monotonic() - started < 3
    db_session.rollback()
