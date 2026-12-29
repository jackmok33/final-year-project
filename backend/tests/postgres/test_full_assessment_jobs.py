"""PostgreSQL tests for queued full-assessment jobs from upload to tutor decision."""

import asyncio
import json
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, update

from app.assessments.flow.config import load_assessment_config
from app.assessments.flow.jobs import claim, finish
from app.assessments.flow.orchestrator import AssessmentWorkflow
from app.assessments.flow.worker import run_one
from app.db import session_factory
from app.inference.client import InferenceClient
from app.main import create_app
from app.models import AssessmentJob, Document, EnglishTestCheck, Programme, StoredRubric
from app.seed import seed_demo
from tests.document_fixtures import auth, sign_in_everyone
from tests.full_assessment_fixtures import DOCUMENTS, fake_response
from tests.inference_fakes import SETTINGS, connect_qwen

pytestmark = pytest.mark.postgres


@pytest.fixture
def flow_client(db_session, db_engine, monkeypatch, tmp_path):
    seed_demo(db_session)
    db_session.commit()
    sign_in_everyone(db_session)
    monkeypatch.setenv("DATABASE_URL", db_engine.url.render_as_string(hide_password=False))
    connect_qwen(monkeypatch)
    with TestClient(create_app()) as client:
        yield client, session_factory(db_engine), load_assessment_config()


def upload_application(client):
    programme = client.post(
        "/api/v1/programmes", json={"name": "Full synthetic flow"}, headers=auth()
    )
    assert programme.status_code == 201
    programme_id = programme.json()["id"]
    response = client.post(
        f"/api/v1/programmes/{programme_id}/applications",
        data={
            "manifest": json.dumps(
                {
                    "candidate": "SYNTHETIC-FULL-FLOW",
                    "intakeYear": "2026-27",
                    "documents": [
                        {"type": kind, "fileIndex": index} for index, kind in enumerate(DOCUMENTS)
                    ],
                }
            )
        },
        files=[
            ("file", (f"{kind}.pdf", data, "application/pdf")) for kind, data in DOCUMENTS.items()
        ],
        headers=auth(),
    )
    assert response.status_code == 201, response.text
    return response.json()["id"]


def workspace(client, user="tutor-a"):
    return client.get("/api/v1/workspace", headers=auth(user)).json()


def process(sessions, config):
    async def work():
        async with InferenceClient(
            SETTINGS, transport=httpx.MockTransport(fake_response)
        ) as client:
            assert await run_one(sessions, config, AssessmentWorkflow(client))

    asyncio.run(work())


def test_upload_queue_worker_saved_score_and_tutor_decision(flow_client):
    client, sessions, config = flow_client
    identity = upload_application(client)
    path = f"/api/v1/applications/{identity}/evaluations"
    assert client.post(path).status_code == 401
    assert client.post(path, headers=auth("tutor-b")).status_code == 404
    assert client.post(path, headers=auth("admin-a")).status_code == 403
    with ThreadPoolExecutor(max_workers=2) as threads:
        responses = [threads.submit(client.post, path, headers=auth()) for _ in range(2)]
    first, second = [response.result() for response in responses]
    assert first.status_code == second.status_code == 202
    assert first.json() == second.json()
    run = workspace(client)["applications"][0]["runs"][-1]
    assert run["status"] == "queued" and run["overall"] is None and run["sections"] == []
    process(sessions, config)
    data = workspace(client)
    run = data["applications"][0]["runs"][-1]
    assert run["overall"] == 66.67 and len(run["sections"]) == 4
    assert run["simulated"] is False and run["evaluationSource"] == "qwen-langgraph"
    assert run["englishEligibility"]["outcome"] == "meets_requirement"
    assert run["provenance"]["workflowHash"]
    # Tutors see totals. Raw model replies stay on the private job record.
    usage = run["provenance"]["usage"]
    assert usage["calls"] == 11 and usage["failedCalls"] == 0 and usage["promptTokens"] == 110
    with sessions() as session:
        saved = session.get(AssessmentJob, run["id"]).model_calls
    assert len(saved) == 11 and all(call["agent"] and call["reply"] for call in saved)
    assert '"reply"' not in json.dumps(data)
    assert workspace(client, "tutor-b")["applications"] == []
    with TestClient(create_app()) as reopened:
        assert workspace(reopened)["applications"][0]["runs"][-1] == run
    decision = client.post(
        f"/api/v1/applications/{identity}/decisions",
        headers=auth(),
        json={"runId": run["id"], "outcome": "Conditional", "reason": "Synthetic flow reviewed."},
    )
    assert decision.status_code == 200
    assert workspace(client)["applications"][0]["decisions"][-1]["outcome"] == "Conditional"


def test_worker_interruption_preserves_history_and_blocks_late_results(flow_client):
    client, sessions, config = flow_client
    identity = upload_application(client)
    path = f"/api/v1/applications/{identity}/evaluations"
    first = client.post(path, headers=auth()).json()
    job = claim(sessions)
    with sessions.begin() as session:
        session.execute(
            update(AssessmentJob)
            .where(AssessmentJob.id == job.id)
            .values(lease_until=datetime.now(UTC) - timedelta(seconds=1))
        )
    assert workspace(client)["applications"][0]["runs"][-1]["status"] == "failed"
    retry = client.post(path, headers=auth())
    assert retry.status_code == 202 and retry.json()["id"] != first["id"]
    finish(sessions, job, result={"overall": 100})
    process(sessions, config)
    runs = workspace(client)["applications"][0]["runs"]
    assert [run["status"] for run in runs] == ["failed", "awaiting review"]
    assert runs[-1]["overall"] == 66.67


def test_queued_inputs_pin_criteria_and_changed_sources_fail_closed(flow_client):
    client, sessions, config = flow_client
    identity = upload_application(client)
    path = f"/api/v1/applications/{identity}/evaluations"
    assert client.post(path, headers=auth()).status_code == 202
    with sessions.begin() as session:
        job = session.scalar(select(AssessmentJob))
        programme = session.get(Programme, workspace(client)["applications"][0]["programmeId"])
        criteria = dict(job.inputs["criteria"])
        criteria = {
            key: value for key, value in criteria.items() if key not in {"id", "version", "name"}
        }
        rubric = StoredRubric(
            programme_id=programme.id,
            version="2.0",
            criteria={**criteria, "offerFrom": 65, "margin": 0},
        )
        session.add(rubric)
        session.flush()
        programme.active_rubric_id = rubric.id
    process(sessions, config)
    assert workspace(client)["applications"][0]["runs"][-1]["recommendation"] == "Further review"
    assert client.post(path, headers=auth()).status_code == 202
    with sessions.begin() as session:
        doc = session.scalar(select(Document).where(Document.document_type == "cv"))
        doc.pdf_bytes = doc.pdf_bytes[:-1] + b"X"
    process(sessions, config)
    assert workspace(client)["applications"][0]["runs"][-1]["status"] == "failed"


def section(run, key):
    return next(item for item in run["sections"] if item["key"] == key)


def assessed(flow_client):
    client, sessions, config = flow_client
    identity = upload_application(client)
    client.post(f"/api/v1/applications/{identity}/evaluations", headers=auth())
    process(sessions, config)
    return identity, workspace(client)["applications"][0]


def correct(client, application, user="tutor-a", **changes):
    documents = {
        d["type"]: d["id"]
        for d in workspace(client)["documents"]
        if d["applicationId"] == application["id"]
    }
    run = application["runs"][-1]
    payload = {
        "runId": run["id"],
        "section": "cv",
        "original": section(run, "cv")["citations"][0]["claim"],
        "value": "Won the national data science award in 2025.",
        "reason": "The award is printed on the certificate.",
        "documentId": documents["cv"],
        "page": 1,
        **changes,
    }
    return client.post(
        f"/api/v1/applications/{application['id']}/corrections", headers=auth(user), json=payload
    )


def agents_called(sessions, run):
    with sessions() as session:
        return {call["agent"] for call in session.get(AssessmentJob, run["id"]).model_calls}


def test_a_corrected_fact_runs_only_its_agent_and_updates_the_overall_score(flow_client):
    client, sessions, config = flow_client
    _, application = assessed(flow_client)
    before = application["runs"][-1]
    response = correct(client, application)
    assert response.status_code == 202, response.text
    saved = workspace(client)["applications"][0]
    assert saved["runs"][-1]["status"] == "queued"
    assert saved["corrections"][0]["value"].startswith("Won the national")
    # Nothing can be corrected or decided while the new score is pending.
    assert correct(client, application, runId=saved["runs"][-1]["id"]).status_code == 409
    process(sessions, config)
    saved = workspace(client)["applications"][0]
    after = saved["runs"][-1]
    assert after["status"] == "awaiting review" and after["parentRunId"] == before["id"]
    assert agents_called(sessions, after) == {"cv", "summary"}
    assert section(after, "cv")["score"] > section(before, "cv")["score"]
    citation = section(after, "cv")["citations"][0]
    assert citation["claim"].startswith("Won the national") and citation["tutorCorrection"]
    for key in ("academic", "statement", "references"):
        assert section(after, key) == section(before, key)
    assert after["englishEligibility"] == before["englishEligibility"]
    assert after["overall"] > before["overall"]
    assert saved["runs"][0] == before
    with sessions() as session:
        assert len(session.scalars(select(EnglishTestCheck)).all()) == 1


def test_later_runs_keep_corrections_and_a_second_one_replaces_the_first(flow_client):
    client, sessions, config = flow_client
    identity, application = assessed(flow_client)
    correct(client, application)
    process(sessions, config)
    application = workspace(client)["applications"][0]
    value = "Won the regional data science award in 2025."
    first = application["corrections"][0]["value"]
    assert correct(client, application, original=first, value=value).status_code == 202
    process(sessions, config)
    client.post(f"/api/v1/applications/{identity}/evaluations", headers=auth())
    process(sessions, config)
    saved = workspace(client)["applications"][0]
    assert len(saved["corrections"]) == 2
    latest = saved["runs"][-1]
    assert agents_called(sessions, latest) > {"academic", "cv", "statement", "references"}
    assert [c["claim"] for c in section(latest, "cv")["citations"]] == [value]
    with sessions() as session:
        (active,) = session.get(AssessmentJob, latest["id"]).inputs["corrections"]
    assert active["value"] == value and first in active["replaces"]


def test_a_correction_after_new_criteria_reassesses_every_section(flow_client):
    client, sessions, config = flow_client
    _, application = assessed(flow_client)
    with sessions.begin() as session:
        programme = session.get(Programme, application["programmeId"])
        current = session.get(StoredRubric, programme.active_rubric_id)
        rubric = StoredRubric(programme_id=programme.id, version="9.0", criteria=current.criteria)
        session.add(rubric)
        session.flush()
        programme.active_rubric_id = rubric.id
    assert correct(client, application).status_code == 202
    process(sessions, config)
    run = workspace(client)["applications"][0]["runs"][-1]
    assert run["status"] == "awaiting review"
    assert agents_called(sessions, run) > {"academic", "cv", "statement", "references"}


def test_corrections_need_the_owner_a_real_page_and_a_changed_fact(flow_client):
    client, sessions, _ = flow_client
    _, application = assessed(flow_client)
    original = section(application["runs"][-1], "cv")["citations"][0]["claim"]
    assert correct(client, application, user="tutor-b").status_code == 404
    assert correct(client, application, user="admin-a").status_code == 403
    for changes in (
        {"original": "A fact the AI never reported."},
        {"value": original},
        {"value": "   "},
        {"value": "A" * 161},
        {"page": 2},
        {"documentId": "missing"},
        {"section": "english"},
    ):
        assert correct(client, application, **changes).status_code == 422, changes
    assert correct(client, application, runId="old-run").status_code == 409
    saved = workspace(client)["applications"][0]
    assert saved["corrections"] == [] and len(saved["runs"]) == 1
