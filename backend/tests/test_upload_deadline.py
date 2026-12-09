"""Tests for the multipart upload validation time budget."""

import json
from types import SimpleNamespace

import pytest
from fastapi import Request

from app.documents.pdf_validation import ValidatedPdf
from app.workspace import uploads
from app.workspace.uploads import validation_timeout


def test_local_default_and_hosted_validation_budget(monkeypatch):
    monkeypatch.delenv("UPLOAD_VALIDATION_TIMEOUT_SECONDS", raising=False)
    assert validation_timeout() == 180
    monkeypatch.setenv("UPLOAD_VALIDATION_TIMEOUT_SECONDS", "90")
    assert validation_timeout() == 90


@pytest.mark.parametrize("value", ["0", "181", "nan", "inf", "text"])
def test_invalid_validation_budget_rejected(monkeypatch, value):
    monkeypatch.setenv("UPLOAD_VALIDATION_TIMEOUT_SECONDS", value)
    with pytest.raises(ValueError):
        validation_timeout()


@pytest.mark.parametrize("elapsed,status", [(89, 200), (90, 408), (91, 408)])
def test_last_pdf_must_finish_within_budget(client, monkeypatch, elapsed, status):
    clock = [0]
    monkeypatch.setenv("UPLOAD_VALIDATION_TIMEOUT_SECONDS", "90")
    monkeypatch.setattr(
        uploads,
        "anyio",
        SimpleNamespace(current_time=lambda: clock[0], fail_after=uploads.anyio.fail_after),
    )
    files = []
    original_close = uploads.UploadFile.close

    async def close(part):
        await original_close(part)
        files.append(part)

    def validate(contents):
        clock[0] = elapsed
        return ValidatedPdf(contents, 1, "0" * 64)

    monkeypatch.setattr(uploads.UploadFile, "close", close)
    monkeypatch.setattr(uploads, "validate_pdf", validate)

    async def endpoint(request: Request):
        _, prepared = await uploads.read_upload(request, batch=False)
        return {"files": len(prepared)}

    client.app.add_api_route("/deadline-test", endpoint, methods=["POST"])
    response = client.post(
        "/deadline-test",
        data={
            "manifest": json.dumps(
                {
                    "candidate": "Synthetic candidate",
                    "intakeYear": "2026-27",
                    "documents": [{"type": "cv", "fileIndex": 0}],
                }
            )
        },
        files={"file": ("cv.pdf", b"%PDF-synthetic", "application/pdf")},
    )
    assert response.status_code == status
    if status == 408:
        assert response.json()["detail"]["code"] == "VALIDATION_TIMEOUT"
    else:
        assert response.json() == {"files": 1}
    assert len(files) == 1 and files[0].file.closed


def test_bad_server_budget_is_not_reported_as_bad_manifest(client, monkeypatch):
    monkeypatch.setenv("UPLOAD_VALIDATION_TIMEOUT_SECONDS", "invalid")

    async def endpoint(request: Request):
        await uploads.read_upload(request, batch=False)

    client.app.add_api_route("/deadline-test", endpoint, methods=["POST"])
    response = client.post("/deadline-test", files={"file": ("cv.pdf", b"test")})
    assert response.status_code == 503
    assert response.json()["detail"]["code"] == "UPLOAD_VALIDATION_UNAVAILABLE"
