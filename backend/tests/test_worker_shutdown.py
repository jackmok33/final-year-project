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


def claimed_job(monkeypatch, *, attempts_left=True):
    """A claimed job whose saves and returns to the queue are recorded instead of stored."""
    job = SimpleNamespace(id="job", inputs={"workflowHash": "version"})
    saved, requeued = [], []

    def requeue(*_):
        requeued.append(attempts_left)
        return attempts_left

    monkeypatch.setattr(worker, "claim", lambda _: job)
    monkeypatch.setattr(worker, "load_inputs", lambda *_: ([], {}, {}))
    monkeypatch.setattr(worker, "finish", lambda *_, **kwargs: saved.append(kwargs))
    monkeypatch.setattr(worker, "requeue", requeue)
    return saved, requeued


async def unavailable():
    raise InferenceError("INFERENCE_UNAVAILABLE", "Qwen is offline", 503)


@pytest.mark.parametrize("attempts_left", [True, False])
def test_a_lost_model_returns_the_job_until_its_attempts_are_used(monkeypatch, attempts_left):
    saved, requeued = claimed_job(monkeypatch, attempts_left=attempts_left)
    workflow = SimpleNamespace(fingerprint="version")
    assert asyncio.run(worker.run_one(None, None, workflow, check_connection=unavailable))
    assert requeued == [attempts_left]
    if attempts_left:
        assert saved == []
    else:
        assert "unavailable" in saved[0]["error"] and "result" not in saved[0]


@pytest.mark.parametrize("attempts_left", [True, False])
def test_a_stopped_worker_returns_its_job_and_propagates_cancellation(monkeypatch, attempts_left):
    saved, requeued = claimed_job(monkeypatch, attempts_left=attempts_left)

    async def cancelled(*_):
        raise asyncio.CancelledError

    workflow = SimpleNamespace(fingerprint="version", evaluate=cancelled)
    with pytest.raises(asyncio.CancelledError):
        asyncio.run(worker.run_one(None, None, workflow))
    assert requeued == [attempts_left]
    expected = [] if attempts_left else ["The assessment worker was interrupted."]
    assert [item["error"] for item in saved] == expected


def test_a_failure_while_the_model_still_answers_is_not_repeated(monkeypatch):
    saved, requeued = claimed_job(monkeypatch)

    async def broken(*_):
        raise InferenceError("INFERENCE_TIMEOUT", "One slow call", 504)

    async def connected():
        return {"id": "admissions-qwen"}

    workflow = SimpleNamespace(fingerprint="version", evaluate=broken)
    assert asyncio.run(worker.run_one(None, None, workflow, check_connection=connected))
    assert requeued == [] and len(saved) == 1
