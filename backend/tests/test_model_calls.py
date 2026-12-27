"""Queueing, deadlines and per-call records in the inference client."""

import asyncio
import json
from dataclasses import replace

import anyio
import httpx
import pytest

from app.inference.call_log import call_source, record_calls, summarise_calls
from app.inference.client import InferenceClient, InferenceError
from app.inference.config import InferenceConfigurationError, load_inference_config
from tests.inference_fakes import KEY, SETTINGS, completion


@pytest.mark.anyio
async def test_waiting_for_a_busy_single_request_server_is_not_a_timeout():
    """Use a real socket, because the lost scores came from HTTPX's connection pool."""
    busy = asyncio.Lock()
    overlapped = []

    async def serve(reader, writer):
        headers = await reader.readuntil(b"\r\n\r\n")
        length = int(headers.lower().split(b"content-length: ")[1].split(b"\r\n")[0])
        await reader.readexactly(length)
        overlapped.append(busy.locked())
        async with busy:
            await asyncio.sleep(0.3)
        body = json.dumps(completion()).encode()
        writer.write(
            b"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nConnection: close\r\n"
            b"Content-Length: " + str(len(body)).encode() + b"\r\n\r\n" + body
        )
        await writer.drain()
        writer.close()

    server = await asyncio.start_server(serve, "127.0.0.1", 0)
    port = server.sockets[0].getsockname()[1]
    # Six calls need 1.8 seconds in total, more than any one request is allowed.
    settings = replace(SETTINGS, base_url=f"http://127.0.0.1:{port}/v1", timeout_seconds=1)
    async with server, InferenceClient(settings) as client:
        with record_calls() as calls:
            await asyncio.gather(*(client.generate(f"Call {index}") for index in range(6)))
    assert not any(overlapped)
    assert all(call["error"] is None and call["seconds"] < 1 for call in calls)
    assert max(call["queuedSeconds"] for call in calls) > 1


@pytest.mark.anyio
async def test_long_replies_receive_a_longer_deadline():
    waits = []

    def transport(request):
        waits.append(request.extensions["timeout"]["read"])
        return httpx.Response(200, json=completion())

    async with InferenceClient(SETTINGS, transport=httpx.MockTransport(transport)) as client:
        await client.generate("Short")
        await client.generate("Long", combined_judgement=True, max_tokens=2048)
    # At about 20 tokens a second, a full 2,048-token reply takes over 100 seconds.
    assert waits[0] == SETTINGS.timeout_seconds and waits[1] > 2048 / 20


@pytest.mark.anyio
async def test_combined_judgements_are_text_only_and_bounded():
    async with InferenceClient(
        SETTINGS, transport=httpx.MockTransport(lambda _: httpx.Response(500))
    ) as client:
        with pytest.raises(ValueError):
            await client.generate("Judge", max_tokens=2048)
        with pytest.raises(ValueError):
            await client.generate("Judge", combined_judgement=True, max_tokens=2049)


@pytest.mark.anyio
async def test_records_keep_usage_and_replies_for_success_and_failure():
    replies = [
        httpx.Response(200, content=json.dumps(completion('{"ok": true}\x00\ud800'))),
        httpx.Response(
            200,
            json=completion(
                "cut",
                choices=[
                    {"message": {"role": "assistant", "content": "cut"}, "finish_reason": "length"}
                ],
            ),
        ),
        httpx.Response(503),
    ]
    async with InferenceClient(
        SETTINGS, transport=httpx.MockTransport(lambda _: replies.pop(0))
    ) as client:
        with record_calls() as calls:
            with call_source(agent="cv", stage="extract"):
                await client.generate("One")
            for expected in ("INFERENCE_INCOMPLETE_RESPONSE", "INFERENCE_BUSY"):
                with pytest.raises(InferenceError), call_source(retry=True):
                    await client.generate("Again")
                assert calls[-1]["error"] == expected
    assert calls[0]["agent"] == "cv" and calls[0]["promptTokens"] == 10
    # PostgreSQL JSON cannot store these characters.
    assert "\x00" not in calls[0]["reply"] and "\ud800" not in calls[0]["reply"]
    assert calls[1]["reply"] == "cut" and calls[1]["finishReason"] == "length"
    assert KEY not in json.dumps(calls)
    summary = summarise_calls(calls)
    assert (summary["calls"], summary["failedCalls"], summary["retries"]) == (3, 2, 2)
    assert summary["promptTokens"] == 20 and "reply" not in summary


@pytest.mark.anyio
async def test_model_check_returns_the_served_checkpoint():
    model = {"id": "admissions-qwen", "root": "/models/fp8", "max_model_len": 8192, "x": []}
    async with InferenceClient(
        SETTINGS,
        transport=httpx.MockTransport(lambda _: httpx.Response(200, json={"data": [model]})),
    ) as client:
        served = await client.check_model()
    assert served == {"id": "admissions-qwen", "root": "/models/fp8", "max_model_len": 8192}


def test_parallel_requests_default_to_the_servers_single_slot(monkeypatch):
    monkeypatch.setenv("QWEN_BASE_URL", SETTINGS.base_url)
    monkeypatch.setenv("QWEN_API_KEY", KEY)
    assert load_inference_config().connection.max_parallel_requests == 1
    monkeypatch.setenv("QWEN_MAX_PARALLEL_REQUESTS", "3")
    assert load_inference_config().connection.max_parallel_requests == 3
    monkeypatch.setenv("QWEN_MAX_PARALLEL_REQUESTS", "9")
    with pytest.raises(InferenceConfigurationError):
        load_inference_config()


@pytest.mark.anyio
async def test_a_cancelled_waiter_releases_its_place():
    async with InferenceClient(
        SETTINGS, transport=httpx.MockTransport(lambda _: httpx.Response(200, json=completion()))
    ) as client:
        await client._request_slots.acquire()
        with anyio.move_on_after(0.05) as scope:
            await client.generate("Waiting")
        assert scope.cancelled_caught
        client._request_slots.release()
        assert (await client.generate("Next")).text == "Test response"
