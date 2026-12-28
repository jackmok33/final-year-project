"""Bounded Chat Completions client for Qwen/vLLM and explicit OpenAI testing."""

import base64
import json
import math
import re
import struct
import time
from dataclasses import dataclass
from typing import Annotated, Literal

import anyio
import httpx
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.inference.call_log import logged_call
from app.inference.config import InferenceSettings

MAX_RESPONSE_BYTES = 2 * 1024 * 1024
MAX_IMAGE_BYTES = 2 * 1024 * 1024
MAX_PROMPT_CHARACTERS = 16000
MAX_OUTPUT_TOKENS = 512
MAX_THINKING_OUTPUT_TOKENS = 2048
MAX_THINKING_TOKENS = 1024
# The single-agent baseline judges every section in one reply.
MAX_COMBINED_OUTPUT_TOKENS = 2048
# The server counts the prompt, page image and reply together.
MAX_CONTEXT_TOKENS = 8192
# Qwen3.5-9B on the pinned GPU writes about 20 tokens a second (December live runs).
# Longer replies get a deadline that allows for this, plus reading the prompt.
SLOWEST_TOKENS_PER_SECOND = 16
PROMPT_SECONDS = 30
MAX_DOCUMENT_EDGE = 1536
MAX_DOCUMENT_OUTPUT_TOKENS = 1536
OPENAI_QUOTA_CODES = {
    "credit_balance_exhausted",
    "organization_spend_limit_exceeded",
    "project_spend_limit_exceeded",
    "organization_usage_limit_exceeded",
    "insufficient_quota",
}


class InferenceError(RuntimeError):
    def __init__(self, code: str, message: str, status_code: int = 502):
        self.code = code
        self.status_code = status_code
        super().__init__(message)


@dataclass(frozen=True)
class Generation:
    model: str
    text: str
    data: dict | None
    usage: dict[str, int] | None
    reasoning_used: bool = False


class _Message(BaseModel):
    role: Literal["assistant"]
    content: str
    reasoning: str | None = None
    reasoning_content: str | None = None


class _Choice(BaseModel):
    message: _Message
    finish_reason: str


class _Usage(BaseModel):
    model_config = ConfigDict(strict=True)
    prompt_tokens: int = Field(ge=0)
    completion_tokens: int = Field(ge=0)
    total_tokens: int = Field(ge=0)


class _Completion(BaseModel):
    model: str
    choices: Annotated[list[_Choice], Field(min_length=1, max_length=1)]
    usage: _Usage | None = None


def _reject_nonfinite(value: str):
    raise ValueError("Non-finite JSON number")


def _finite_float(value: str) -> float:
    number = float(value)
    if not math.isfinite(number):
        raise ValueError("JSON number exceeds the finite range")
    return number


def _parse_json(raw):
    return json.loads(raw, parse_constant=_reject_nonfinite, parse_float=_finite_float)


def _image_url(raw: bytes, *, max_edge: int = 1024) -> str:
    if (
        not isinstance(raw, bytes)
        or not 24 <= len(raw) <= MAX_IMAGE_BYTES
        or raw[:8] != b"\x89PNG\r\n\x1a\n"
        or raw[12:16] != b"IHDR"
        or not all(1 <= size <= max_edge for size in struct.unpack(">II", raw[16:24]))
    ):
        raise ValueError(f"Supply one PNG, at most 2 MiB and {max_edge} pixels per edge.")
    return "data:image/png;base64," + base64.b64encode(raw).decode("ascii")


class InferenceClient:
    """One pooled client per backend lifespan; each generation has separate messages."""

    def __init__(
        self, settings: InferenceSettings, *, transport: httpx.AsyncBaseTransport | None = None
    ):
        self.settings = settings
        # Requests wait here, outside every HTTP deadline. Otherwise a request that is only
        # waiting for a connection or for the GPU's queue would be reported as a timeout.
        # The thinking profile always sends one request at a time.
        parallel = 1 if settings.judgement_thinking else settings.max_parallel_requests
        self._request_slots = anyio.Semaphore(parallel)
        self._http = httpx.AsyncClient(
            base_url=settings.base_url + "/",
            headers={"Authorization": "Bearer " + settings.api_key},
            limits=httpx.Limits(max_connections=parallel, max_keepalive_connections=parallel),
            follow_redirects=False,
            trust_env=False,
            transport=transport,
        )

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_):
        await self._http.aclose()

    async def _read_json(self, response: httpx.Response) -> dict:
        raw = bytearray()
        async for chunk in response.aiter_bytes(chunk_size=65536):
            raw.extend(chunk)
            if len(raw) > MAX_RESPONSE_BYTES:
                raise InferenceError(
                    "INFERENCE_INVALID_RESPONSE", "The inference response exceeded its limit."
                )
        value = _parse_json(raw)
        if not isinstance(value, dict):
            raise ValueError
        return value

    async def _request(
        self,
        route: str,
        payload: dict | None = None,
        record: dict | None = None,
        deadline: float | None = None,
    ) -> dict:
        queued = time.monotonic()
        async with self._request_slots:
            if record is not None:
                record["queuedSeconds"] = time.monotonic() - queued
            return await self._send(route, payload, deadline or self.settings.timeout_seconds)

    async def _send(self, route: str, payload: dict | None, deadline: float) -> dict:
        try:
            # HTTPX read timeouts are per chunk; also bound the entire operation.
            with anyio.fail_after(deadline):
                async with self._http.stream(
                    "GET" if payload is None else "POST",
                    route,
                    json=payload,
                    timeout=httpx.Timeout(deadline, connect=5, write=10, pool=5),
                ) as response:
                    status = response.status_code
                    if status in {401, 403}:
                        raise InferenceError(
                            "INFERENCE_AUTH_FAILED",
                            "The inference provider rejected backend credentials.",
                        )
                    if status == 429 and self.settings.provider == "openai":
                        try:
                            error = (await self._read_json(response)).get("error")
                        except (ValueError, UnicodeError, RecursionError):
                            error = None
                        if isinstance(error, dict) and (
                            (
                                isinstance(error.get("code"), str)
                                and error["code"] in OPENAI_QUOTA_CODES
                            )
                            or error.get("type") == "insufficient_quota"
                        ):
                            raise InferenceError(
                                "INFERENCE_QUOTA_EXHAUSTED",
                                "OpenAI API credits or usage limits prevent requests.",
                                503,
                            )
                    if status in {429, 503}:
                        raise InferenceError(
                            "INFERENCE_BUSY", "The inference provider is busy or not ready.", 503
                        )
                    if status != 200:
                        raise InferenceError(
                            "INFERENCE_HTTP_ERROR",
                            "The inference provider returned an unsuccessful response.",
                        )
                    value = await self._read_json(response)
                    if "error" in value:
                        raise ValueError
                    return value
        except (httpx.TimeoutException, TimeoutError):
            raise InferenceError(
                "INFERENCE_TIMEOUT",
                "The inference provider did not respond before the deadline.",
                504,
            ) from None
        except httpx.RequestError:
            raise InferenceError(
                "INFERENCE_UNAVAILABLE", "Cannot reach the inference endpoint.", 503
            ) from None
        except (ValueError, UnicodeError, RecursionError):
            raise InferenceError(
                "INFERENCE_INVALID_RESPONSE", "The inference provider returned invalid JSON."
            ) from None

    async def check_model(self) -> dict:
        """Confirm the configured alias is served and return the server's own description."""
        value = await self._request("models")
        models = value.get("data")
        if not isinstance(models, list):
            raise InferenceError(
                "INFERENCE_INVALID_RESPONSE",
                "The inference provider returned an invalid model list.",
            )
        served = next(
            (m for m in models if isinstance(m, dict) and m.get("id") == self.settings.model), None
        )
        if served is None:
            raise InferenceError(
                "INFERENCE_MODEL_UNAVAILABLE", "The configured model is not available.", 503
            )
        # vLLM reports the loaded checkpoint as `root`; other servers may omit it.
        return {
            key: value
            for key in ("id", "root", "max_model_len")
            if isinstance(value := served.get(key), str | int)
        }

    async def generate(
        self,
        prompt: str,
        *,
        system_prompt: str | None = None,
        image_png: bytes | None = None,
        json_output: bool = False,
        json_schema: dict | None = None,
        max_tokens: int = MAX_OUTPUT_TOKENS,
        thinking: bool = False,
        thinking_token_budget: int = MAX_THINKING_TOKENS,
        document_mode: bool = False,
        combined_judgement: bool = False,
    ) -> Generation:
        if not isinstance(prompt, str) or not prompt.strip():
            raise ValueError("A nonempty prompt is required.")
        if system_prompt is not None and (
            not isinstance(system_prompt, str) or not system_prompt.strip()
        ):
            raise ValueError("The optional system prompt must be nonempty text.")
        if len(prompt) + len(system_prompt or "") > MAX_PROMPT_CHARACTERS:
            raise ValueError("Combined prompt text exceeds the client limit.")
        if json_schema is not None and (
            not json_output or not isinstance(json_schema, dict) or not json_schema
        ):
            raise ValueError("A JSON schema requires JSON output.")
        if type(thinking) is not bool or (thinking and self.settings.provider != "qwen"):
            raise ValueError("Thinking mode requires the Qwen provider and a boolean switch.")
        if type(document_mode) is not bool or (
            document_mode and (self.settings.provider != "qwen" or image_png is None or thinking)
        ):
            raise ValueError("Document mode requires a non-thinking Qwen image request.")
        if type(combined_judgement) is not bool or (
            combined_judgement and (self.settings.provider != "qwen" or image_png is not None)
        ):
            raise ValueError("A combined judgement requires a text-only Qwen request.")
        output_limit = (
            MAX_DOCUMENT_OUTPUT_TOKENS
            if document_mode
            else MAX_THINKING_OUTPUT_TOKENS
            if thinking
            else MAX_OUTPUT_TOKENS
        )
        if combined_judgement:
            output_limit = MAX_COMBINED_OUTPUT_TOKENS + (MAX_THINKING_TOKENS if thinking else 0)
        if type(max_tokens) is not int or not 1 <= max_tokens <= output_limit:
            raise ValueError("Output tokens exceed the selected mode limit.")
        if thinking and (
            type(thinking_token_budget) is not int
            or not 1 <= thinking_token_budget <= MAX_THINKING_TOKENS
            or thinking_token_budget + MAX_OUTPUT_TOKENS > max_tokens
        ):
            raise ValueError("Reserve final-answer tokens after the bounded thinking budget.")
        content = prompt
        if image_png is not None:
            content = [
                {"type": "text", "text": prompt},
                {
                    "type": "image_url",
                    "image_url": {
                        "url": _image_url(
                            image_png, max_edge=MAX_DOCUMENT_EDGE if document_mode else 1024
                        )
                    },
                },
            ]
        messages = []
        if system_prompt is not None:
            messages.append({"role": "system", "content": system_prompt})
        messages.append({"role": "user", "content": content})
        payload = {
            "model": self.settings.model,
            "messages": messages,
            "stream": False,
        }
        if self.settings.provider == "qwen":
            payload.update(
                max_tokens=max_tokens,
                temperature=0,
                chat_template_kwargs={"enable_thinking": thinking},
            )
            if thinking:
                payload.update(
                    temperature=0.6,
                    top_p=0.95,
                    top_k=20,
                    seed=0,
                    thinking_token_budget=thinking_token_budget,
                )
        else:
            payload.update(max_completion_tokens=max_tokens, reasoning_effort="none", store=False)
        if json_schema is not None:
            # vLLM constrains decoding to the schema; Python validation still applies.
            payload["response_format"] = {
                "type": "json_schema",
                "json_schema": {"name": "response", "schema": json_schema},
            }
        elif json_output:
            payload["response_format"] = {"type": "json_object"}
        deadline = self.settings.timeout_seconds
        if max_tokens > MAX_OUTPUT_TOKENS:
            deadline = max(deadline, PROMPT_SECONDS + max_tokens / SLOWEST_TOKENS_PER_SECOND)
        with logged_call(image=image_png is not None, thinking=thinking) as record:
            return self._read_completion(
                await self._request("chat/completions", payload, record, deadline),
                record,
                json_output=json_output,
                thinking=thinking,
            )

    def _read_completion(
        self, value: dict, record: dict, *, json_output: bool, thinking: bool
    ) -> Generation:
        try:
            completion = _Completion.model_validate(value)
            choice = completion.choices[0]
            usage = completion.usage.model_dump() if completion.usage is not None else None
            record.update(
                model=completion.model,
                finishReason=choice.finish_reason,
                promptTokens=(usage or {}).get("prompt_tokens"),
                completionTokens=(usage or {}).get("completion_tokens"),
                reply=choice.message.content,
            )
            same_model = completion.model == self.settings.model
            if self.settings.provider == "openai" and not re.search(
                r"-\d{4}-\d{2}-\d{2}$", self.settings.model
            ):
                # OpenAI may report the dated snapshot behind a requested alias.
                same_model = same_model or bool(
                    re.fullmatch(
                        re.escape(self.settings.model) + r"-\d{4}-\d{2}-\d{2}", completion.model
                    )
                )
            if not same_model or not choice.message.content.strip():
                raise ValueError
            if choice.finish_reason != "stop":
                raise InferenceError(
                    "INFERENCE_INCOMPLETE_RESPONSE",
                    "The inference provider did not finish its response.",
                )
            if thinking and not (choice.message.reasoning or choice.message.reasoning_content):
                raise InferenceError(
                    "INFERENCE_REASONING_UNAVAILABLE",
                    "The endpoint did not return separate reasoning for a thinking request.",
                )
            data = None
            if json_output:
                data = _parse_json(choice.message.content)
                if not isinstance(data, dict):
                    raise ValueError
        except (ValidationError, ValueError, RecursionError):
            raise InferenceError(
                "INFERENCE_INVALID_RESPONSE",
                "The inference response did not match the requested format.",
            ) from None
        return Generation(
            model=completion.model,
            text=choice.message.content,
            data=data,
            usage=usage,
            reasoning_used=bool(choice.message.reasoning or choice.message.reasoning_content),
        )
