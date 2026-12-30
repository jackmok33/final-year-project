"""PostgreSQL tests that uploads queue themselves and keep their place while the model is off."""

import asyncio
import json

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, update

from app.assessments.english_test.graph import EnglishTestWorkflow
from app.assessments.flow.config import load_assessment_config
from app.assessments.flow.jobs import MAX_ATTEMPTS, claim, requeue
from app.assessments.flow.orchestrator import AssessmentWorkflow
from app.assessments.flow.worker import run_next
from app.assessments.shared import specialist
from app.db import session_factory
from app.inference.client import InferenceClient, InferenceError
from app.main import create_app
from app.models import Application, AssessmentJob, Programme
from app.seed import seed_demo
from tests.document_fixtures import auth, sign_in_everyone, workspace
from tests.full_assessment_fixtures import DOCUMENTS, fake_response
from tests.inference_fakes import SETTINGS, connect_qwen

pytestmark = pytest.mark.postgres


@pytest.fixture
def queue(db_session, db_engine, monkeypatch):
    seed_demo(db_session)
    db_session.commit()
    sign_in_everyone(db_session)
    monkeypatch.setenv("DATABASE_URL", db_engine.url.render_as_string(hide_password=False))
    monkeypatch.setattr(specialist, "RETRY_DELAYS", ())
    connect_qwen(monkeypatch)
    with TestClient(create_app()) as client:
        yield client, session_factory(db_engine)


def new_programme(client):
    response = client.post("/api/v1/programmes", json={"name": "Upload queue"}, headers=auth())
    return response.json()["id"]


def upload_batch(client, programme_id, size, kinds=("transcript",)):
    """Upload applicants C-01, C-02 and so on, each with the named synthetic documents."""
    applications, files = [], []
    for number in range(1, size + 1):
        documents = []
        for kind in kinds:
            documents.append({"type": kind, "fileIndex": len(files)})
            files.append(("file", (f"{kind}.pdf", DOCUMENTS[kind], "application/pdf")))
        applications.append({"candidate": f"C-{number:02}", "documents": documents})
    manifest = {"intakeYear": "2026-27", "filename": "batch.zip", "applications": applications}
    response = client.post(
        f"/api/v1/programmes/{programme_id}/batches",
        data={"manifest": json.dumps(manifest)},
        files=files,
        headers=auth(),
    )
    assert response.status_code == 201, response.text


def statuses(client):
    """Each candidate's latest run status."""
    return {
        app["candidate"]: app["runs"][-1]["status"] if app["runs"] else None
        for app in workspace(client)["applications"]
    }


def work(sessions, respond=fake_response):
    """One turn of the worker's loop against a synthetic model server."""

    def reply(request):
        if request.url.path.endswith("/models") and respond is fake_response:
            return httpx.Response(200, json={"data": [{"id": SETTINGS.model}]})
        return respond(request)

    async def turn():
        async with InferenceClient(SETTINGS, transport=httpx.MockTransport(reply)) as client:
            return await run_next(
                sessions,
                load_assessment_config(),
                AssessmentWorkflow(client),
                EnglishTestWorkflow(client),
                client.check_model,
            )

    return asyncio.run(turn())


def switched_off(_request):
    raise httpx.ConnectError("The model server is off")


def switched_off_after(calls):
    """A server that lists its model and answers a few calls before it is switched off."""
    answered = []

    def respond(request):
        if len(answered) >= calls:
            switched_off(request)
        if request.url.path.endswith("/models"):
            return httpx.Response(200, json={"data": [{"id": SETTINGS.model}]})
        answered.append(1)
        return fake_response(request)

    return respond


def test_every_applicant_in_a_batch_is_queued_in_upload_order(queue):
    client, sessions = queue
    upload_batch(client, new_programme(client), 50)
    assert set(statuses(client).values()) == {"queued"}
    assert list(statuses(client)) == [f"C-{n:02}" for n in range(1, 51)]
    claimed = [claim(sessions).application_id for _ in range(50)]
    assert claim(sessions) is None
    with sessions() as session:
        names = dict(session.execute(select(Application.id, Application.candidate_reference)).all())
    assert [names[identity] for identity in claimed] == [f"C-{n:02}" for n in range(1, 51)]


def test_uploads_are_saved_without_a_run_when_they_cannot_be_assessed(queue, monkeypatch):
    client, sessions = queue
    programme_id = new_programme(client)
    with sessions.begin() as session:
        session.execute(
            update(Programme).where(Programme.id == programme_id).values(active_rubric_id=None)
        )
    upload_batch(client, programme_id, 1)
    assert statuses(client) == {"C-01": None}
    monkeypatch.delenv("QWEN_BASE_URL")
    monkeypatch.delenv("QWEN_API_KEY")
    with TestClient(create_app()) as disconnected:
        response = disconnected.post(
            "/api/v1/programmes", json={"name": "No model"}, headers=auth()
        )
        upload_batch(disconnected, response.json()["id"], 1)
        assert set(statuses(disconnected).values()) == {None}
    with sessions() as session:
        assert session.scalar(select(AssessmentJob)) is None


def test_applicants_wait_while_the_model_is_off_and_run_when_it_is_back(queue):
    client, sessions = queue
    upload_batch(client, new_programme(client), 2, kinds=tuple(DOCUMENTS))
    for _ in range(MAX_ATTEMPTS + 1):
        with pytest.raises(InferenceError):
            work(sessions, switched_off)
    assert statuses(client) == {"C-01": "queued", "C-02": "queued"}
    assert work(sessions)
    assert statuses(client) == {"C-01": "awaiting review", "C-02": "queued"}


def test_an_applicant_interrupted_by_a_lost_model_is_assessed_again(queue):
    client, sessions = queue
    upload_batch(client, new_programme(client), 1, kinds=tuple(DOCUMENTS))
    assert work(sessions, switched_off_after(4))
    assert statuses(client) == {"C-01": "queued"}
    assert work(sessions)
    (application,) = workspace(client)["applications"]
    (run,) = application["runs"]
    assert run["status"] == "awaiting review" and run["overall"] == 66.67


def test_a_job_that_never_finishes_leaves_the_queue(queue):
    client, sessions = queue
    upload_batch(client, new_programme(client), 1)
    for _ in range(MAX_ATTEMPTS - 1):
        assert requeue(sessions, claim(sessions))
        assert statuses(client) == {"C-01": "queued"}
    job = claim(sessions)
    assert not requeue(sessions, job)
    with sessions() as session:
        assert session.get(AssessmentJob, job.id).status == "running"
