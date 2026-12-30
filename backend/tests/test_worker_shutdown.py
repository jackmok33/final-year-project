"""Tests for assessment worker cancellation, shutdown and Qwen outages."""

import asyncio
import signal
from types import SimpleNamespace

import pytest

from app.assessments.flow import worker
from app.inference.client import InferenceError


def test_sigterm_cancels_in_flight_worker_and_runs_cleanup(monkeypatch):
    async def scenario():
        started, cleaned = asyncio.Event(), asyncio.Event()

        async def fake_run():
            try:
                started.set()
                await asyncio.Event().wait()
            finally:
                cleaned.set()

        loop = asyncio.get_running_loop()
        handlers = {}
        monkeypatch.setattr(worker, "run", fake_run)
        monkeypatch.setattr(
            loop, "add_signal_handler", lambda sig, callback: handlers.update({sig: callback})
        )
        monkeypatch.setattr(loop, "remove_signal_handler", lambda sig: handlers.pop(sig, None))
        supervisor = asyncio.create_task(worker.run_until_stopped())
        await started.wait()
        handlers[signal.SIGTERM]()
        await asyncio.wait_for(supervisor, 1)
        assert cleaned.is_set() and not handlers

    asyncio.run(scenario())


def test_unavailable_qwen_fails_queued_job_before_assessment(monkeypatch):
    job = SimpleNamespace(id="job", inputs={"workflowHash": "version"})
    workflow = SimpleNamespace(fingerprint="version")
    saved = []
    monkeypatch.setattr(worker, "claim", lambda _: job)
    monkeypatch.setattr(worker, "load_inputs", lambda *_: ([], {}, {}))
    monkeypatch.setattr(worker, "finish", lambda *_, **kwargs: saved.append(kwargs))

    async def unavailable():
        raise InferenceError("INFERENCE_UNAVAILABLE", "Qwen is offline", 503)

    assert asyncio.run(worker.run_one(None, None, workflow, check_connection=unavailable))
    assert len(saved) == 1 and "unavailable" in saved[0]["error"]
    assert "result" not in saved[0]


def test_cancelled_assessment_saves_failure_and_propagates_cancellation(monkeypatch):
    job = SimpleNamespace(id="job", inputs={"workflowHash": "version"})
    saved = []

    async def cancelled(*_):
        raise asyncio.CancelledError

    workflow = SimpleNamespace(fingerprint="version", evaluate=cancelled)
    monkeypatch.setattr(worker, "claim", lambda _: job)
    monkeypatch.setattr(worker, "load_inputs", lambda *_: ([], {}, {}))
    monkeypatch.setattr(worker, "finish", lambda *_, **kwargs: saved.append(kwargs))
    with pytest.raises(asyncio.CancelledError):
        asyncio.run(worker.run_one(None, None, workflow))
    assert [item["error"] for item in saved] == ["The assessment worker was interrupted."]
