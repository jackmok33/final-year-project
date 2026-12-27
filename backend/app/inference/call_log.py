"""Record what each model call cost and returned, without changing the caller's arguments.

A worker or experiment opens `record_calls()` around one assessment. The inference client
adds one entry per HTTP generation, labelled by the agents through `call_source()`.
Entries contain model replies, so they are applicant data: store them privately.
"""

import time
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar

_calls: ContextVar[list[dict] | None] = ContextVar("model_calls", default=None)
_source: ContextVar[dict] = ContextVar("model_call_source", default={})


@contextmanager
def record_calls() -> Iterator[list[dict]]:
    """Collect the calls made inside this block, including those in tasks it starts."""
    calls: list[dict] = []
    token = _calls.set(calls)
    try:
        yield calls
    finally:
        _calls.reset(token)


@contextmanager
def call_source(**labels) -> Iterator[None]:
    """Label calls with the agent, stage, page or retry that made them."""
    token = _source.set({**_source.get(), **labels})
    try:
        yield
    finally:
        _source.reset(token)


@contextmanager
def logged_call(**details) -> Iterator[dict]:
    """Time one generation; the client fills in usage and the reply as they arrive."""
    record = {**_source.get(), **details, "queuedSeconds": 0.0, "error": None}
    started = time.monotonic()
    try:
        yield record
    except BaseException as error:
        record["error"] = getattr(error, "code", type(error).__name__)
        raise
    finally:
        if isinstance(record.get("reply"), str):
            # PostgreSQL JSON rejects NUL characters and unpaired surrogates.
            clean = record["reply"].encode("utf-8", "replace").decode("utf-8")
            record["reply"] = clean.replace("\x00", "")
        record["seconds"] = round(time.monotonic() - started - record["queuedSeconds"], 3)
        record["queuedSeconds"] = round(record["queuedSeconds"], 3)
        calls = _calls.get()
        if calls is not None:
            calls.append(record)


def summarise_calls(calls: list[dict]) -> dict:
    """Totals that are safe to show with a run; they contain no reply text."""

    def total(name):
        return sum(call.get(name) or 0 for call in calls)

    return {
        "calls": len(calls),
        "failedCalls": sum(call["error"] is not None for call in calls),
        "retries": sum(bool(call.get("retry")) for call in calls),
        "repairs": sum(bool(call.get("repair")) for call in calls),
        "promptTokens": total("promptTokens"),
        "completionTokens": total("completionTokens"),
        "modelSeconds": round(total("seconds"), 3),
        "queuedSeconds": round(total("queuedSeconds"), 3),
    }
