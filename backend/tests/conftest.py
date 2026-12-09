"""Shared pytest fixtures: isolate real model/DB settings and provide a FastAPI test client."""

import os

import pytest
from fastapi.testclient import TestClient

from app.main import create_app


@pytest.fixture(autouse=True)
def isolate_inference_configuration(monkeypatch, tmp_path):
    # A developer's real model URL/key must never affect the default test suite.
    from app.assessments.english_test import config as english_test_config
    from app.assessments.flow import config as assessment_config
    from app.auth import tokens as document_config
    from app.inference import config as inference_config

    monkeypatch.setattr(inference_config, "BACKEND_DIR", tmp_path)
    monkeypatch.setattr(document_config, "BACKEND_DIR", tmp_path)
    monkeypatch.setattr(english_test_config, "BACKEND_DIR", tmp_path)
    monkeypatch.setattr(assessment_config, "BACKEND_DIR", tmp_path)
    monkeypatch.delenv("DOCUMENT_API_TOKENS_FILE", raising=False)
    for name in list(os.environ):
        if name.startswith(
            ("QWEN_", "OPENAI_", "INFERENCE_", "ENGLISH_TEST_", "ASSESSMENT_", "UPLOAD_")
        ):
            monkeypatch.delenv(name)


@pytest.fixture(autouse=True)
def immediate_inference_retries(monkeypatch):
    from app.assessments.shared import specialist

    monkeypatch.setattr(specialist, "RETRY_DELAYS", (0, 0))


@pytest.fixture
def anyio_backend():
    return "asyncio"


def pytest_addoption(parser):
    parser.addoption(
        "--run-postgres", action="store_true", help="Run tests in the dedicated PostgreSQL test DB"
    )


def pytest_collection_modifyitems(config, items):
    if not config.getoption("--run-postgres"):
        skip = pytest.mark.skip(reason="Use --run-postgres with a dedicated TEST_DATABASE_URL")
        for item in items:
            if item.get_closest_marker("postgres") is not None:
                item.add_marker(skip)


@pytest.fixture
def client():
    with TestClient(create_app()) as client:
        yield client


@pytest.fixture
def payload():
    application_id = "APP-2026-0143"
    return {
        "applicationId": application_id,
        "criteria": {
            "id": "rubric-1",
            "version": "1.0",
            "weights": {"academic": 50, "cv": 25, "statement": 25},
            "rejectBelow": 60,
            "offerFrom": 80,
            "margin": 3,
            "mandatoryRule": "Relevant undergraduate qualification",
        },
        "documents": [
            {
                "id": f"{application_id}-{kind}",
                "type": kind,
                "pages": 4 if kind == "transcript" else 2,
            }
            for kind in ("transcript", "cv", "statement")
        ],
        "grade": 74,
        "modelAvailable": False,
        "parentRunId": "previous-run",
    }
