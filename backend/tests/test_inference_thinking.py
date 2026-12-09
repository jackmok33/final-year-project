"""Tests for Qwen judgement 'thinking' mode and how it pins job fingerprints."""

import json
from dataclasses import replace

import httpx
import pytest

from app.assessments.flow.config import workflow_fingerprint
from app.assessments.shared.documents import SourceDocument
from app.assessments.shared.specialist import SectionWorkflow
from app.inference.client import InferenceClient, InferenceError
from app.inference.config import InferenceConfigurationError, load_inference_config
from tests.full_assessment_fixtures import CRITERIA, DOCUMENTS, fake_response
from tests.inference_fakes import OPENAI_SETTINGS, SETTINGS, completion
from tests.test_inference_config import configure


@pytest.mark.anyio
async def test_thinking_splits_reasoning_from_validated_json():
    def respond(request):
        body = json.loads(request.content)
        assert body["chat_template_kwargs"] == {"enable_thinking": True}
        assert body["max_tokens"] == 2048 and body["thinking_token_budget"] == 1024
        assert body["temperature"] == 0.6 and body["seed"] == 0
        value = completion('{"ok":true}')
        value["choices"][0]["message"]["reasoning"] = "Synthetic private reasoning."
        return httpx.Response(200, json=value)

    async with InferenceClient(SETTINGS, transport=httpx.MockTransport(respond)) as client:
        result = await client.generate(
            "Synthetic test", json_output=True, thinking=True, max_tokens=2048
        )
    assert result.data == {"ok": True} and result.reasoning_used
    assert "reasoning" not in result.text


@pytest.mark.anyio
async def test_missing_parser_output_fails_instead_of_claiming_thinking():
    transport = httpx.MockTransport(lambda _: httpx.Response(200, json=completion('{"ok":true}')))
    async with InferenceClient(SETTINGS, transport=transport) as client:
        with pytest.raises(InferenceError, match="separate reasoning"):
            await client.generate("Synthetic test", thinking=True, max_tokens=2048)


@pytest.mark.anyio
@pytest.mark.parametrize(
    "options",
    [
        {"thinking": True},
        {"thinking": "high", "max_tokens": 2048},
        {"thinking": True, "max_tokens": 2049},
        {"thinking": True, "max_tokens": 2048, "thinking_token_budget": 1025},
        {"thinking": True, "max_tokens": 2048, "thinking_token_budget": True},
    ],
)
async def test_bad_thinking_budgets_never_send_requests(options):
    def unexpected(_):
        pytest.fail("Invalid budgets must not reach the endpoint")

    async with InferenceClient(SETTINGS, transport=httpx.MockTransport(unexpected)) as client:
        with pytest.raises(ValueError):
            await client.generate("Synthetic test", **options)


@pytest.mark.anyio
async def test_openai_cannot_use_qwen_thinking():
    async with InferenceClient(OPENAI_SETTINGS) as client:
        with pytest.raises(ValueError):
            await client.generate("Synthetic test", thinking=True, max_tokens=2048)


@pytest.mark.anyio
async def test_only_specialist_judgement_uses_thinking():
    calls = []

    def respond(request):
        body = json.loads(request.content)
        calls.append(body)
        response = fake_response(request)
        if body["chat_template_kwargs"]["enable_thinking"]:
            value = response.json()
            value["choices"][0]["message"]["reasoning"] = "Synthetic test reasoning."
            return httpx.Response(200, json=value)
        return response

    async with InferenceClient(
        replace(SETTINGS, judgement_thinking=True), transport=httpx.MockTransport(respond)
    ) as client:
        result = await SectionWorkflow(client, "cv").evaluate(
            [SourceDocument("cv", DOCUMENTS["cv"], 1)], CRITERIA
        )
    assert result.score == 66.67
    assert len(calls) == 2
    assert not calls[0]["chat_template_kwargs"]["enable_thinking"]
    assert calls[1]["chat_template_kwargs"]["enable_thinking"]


@pytest.mark.parametrize("enabled", ["false", "true"])
def test_switch_and_job_fingerprint_pin_the_profile(monkeypatch, enabled):
    configure(monkeypatch, QWEN_JUDGEMENT_THINKING=enabled)
    assert load_inference_config().connection.judgement_thinking == (enabled == "true")
    assert workflow_fingerprint() == workflow_fingerprint(judgement_thinking=enabled == "true")
    assert workflow_fingerprint(judgement_thinking=True) != workflow_fingerprint(
        judgement_thinking=False
    )


def test_invalid_switch_fails(monkeypatch):
    configure(monkeypatch, QWEN_JUDGEMENT_THINKING="high")
    with pytest.raises(InferenceConfigurationError):
        load_inference_config()


@pytest.mark.anyio
async def test_thinking_profile_queues_requests_before_the_http_deadline():
    import asyncio

    import anyio

    active = 0
    peak = 0

    async def respond(request):
        nonlocal active, peak
        active += 1
        peak = max(peak, active)
        try:
            await anyio.sleep(0.02)
            return httpx.Response(200, json=completion("Synthetic result"))
        finally:
            active -= 1

    settings = replace(SETTINGS, judgement_thinking=True)
    async with InferenceClient(settings, transport=httpx.MockTransport(respond)) as client:
        responses = await asyncio.gather(client.generate("First"), client.generate("Second"))
    assert peak == 1 and len(responses) == 2
