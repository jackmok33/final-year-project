# FastAPI backend, inference client and PostgreSQL foundation

The React frontend now uses authenticated FastAPI routes and PostgreSQL for all
business records and original PDFs. Per-account Bearer tokens establish server
identity; active tutor ownership protects applications, evidence and decisions.
The browser retains only tab credentials and interface preferences.

For the separate AWS app VM, production containers, private Qwen tunnel,
operator commands and cost checkpoint, see the
[hosted demo runbook](../deploy/app/RUNBOOK.md). Its local acceptance suite uses
an isolated PostgreSQL volume and a fake model. The deployed AWS workflow and
independent app/GPU shutdown limits have separate dated evidence in the
[deployment verification guide](../deploy/app/VERIFICATION.md).

The database stores immutable criteria, batches, accounts, applications and review
history alongside PDF `bytea`. Synthetic examples can be re-evaluated. The
opt-in full assessment pilot reads approved synthetic PDFs through academic,
CV, statement, reference and English specialists. It saves four section scores,
an overall summary and separate English eligibility. Password login and SSO
remain future work.

The live inference probe passed for text, JSON and a synthetic image against Qwen
on AWS via the private SSH tunnel. The
[inference configuration](#inference-client-and-provider-switch) describes the
local endpoint and API key settings.

## Start

Use Python 3.11 or newer. From the project root:

```sh
python3 -m venv /tmp/ucl-backend-venv
source /tmp/ucl-backend-venv/bin/activate
pip install -r backend/requirements.txt
cd backend
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

The virtual environment is outside the OneDrive project. `requirements.txt`
pins the runtime and test dependencies used for this scaffold.

- Health: <http://127.0.0.1:8000/api/v1/health>
- Interactive API documentation: <http://127.0.0.1:8000/docs>
- OpenAPI contract: <http://127.0.0.1:8000/openapi.json>

First configure/migrate PostgreSQL and issue account tokens as below. Start the
frontend in another terminal with `cd frontend && npm run dev`. Vite proxies `/api`
to port 8000 by default; `VITE_API_BASE_URL` is an optional URL override, not a mode
switch. Sign in with the database email and its issued access token.

## Connected workspace API

All routes below require the private `DOCUMENT_API_TOKENS_FILE` configuration and
a Bearer token. Unknown tokens fail before database access. Never trust a client
userId, role or membership list. Admins can manage accounts but receive no other
tutor's application/document data. All modifications commit before success.

| Route | Purpose |
| --- | --- |
| `GET /api/v1/workspace`, `GET /api/v1/me` | Authorised metadata/history and account identity; no PDF bytes |
| `POST /api/v1/programmes` | Create a privately owned course and initial criteria |
| `PUT /api/v1/programmes/{id}/criteria` | Optimistic, immutable numeric criteria version |
| `POST /api/v1/accounts`, `PUT /api/v1/accounts/{id}` | Admin account changes with last-active-admin protection |
| `POST /api/v1/programmes/{id}/applications` | Multipart applicant manifest plus original PDF parts |
| `POST /api/v1/programmes/{id}/batches` | Multipart batch manifest plus original PDF parts; one transaction |
| `DELETE /api/v1/applications/{id}` | Confirmed owner deletion and cascading originals |
| `POST /api/v1/applications/{id}/evaluations` | Queue a full assessment with HTTP 202 when the pilot is enabled. Otherwise evaluate a supported synthetic presentation fixture. |
| `POST /api/v1/applications/{id}/english-test-checks` | Queue an English-test check for an allowlisted synthetic report. Returns 202 and the active job ID and status. |
| `POST /api/v1/applications/{id}/corrections` | Validate a source/reason and append correction/new synthetic run atomically |
| `POST /api/v1/applications/{id}/decisions` | Record an outcome on the latest available run; flags stay advisory |

Application multipart fields are `manifest` (JSON) and repeated `file` parts. Each
manifest document has `type` and `fileIndex`; every file must be referenced exactly
once. Individual manifests include candidate, intakeYear and optional batchId;
batch manifests include filename, intakeYear and applications. Only references
repeat. The server validates original PDFs and limits independently; an invalid
part rejects the whole applicant/batch. ZIP containers are unpacked and bounded by
the frontend and never stored. Request bodies/spool files, parsing time, per-PDF
size/pages and combined application pages are bounded. Upload slots limit concurrency.

Multipart PDF validation defaults to 180 seconds. Set
`UPLOAD_VALIDATION_TIMEOUT_SECONDS` in the server process environment to a value
from 1 through 180 seconds when a hosted reverse proxy needs a shorter budget.
This setting is not loaded from the backend `.env` file automatically. A PDF that
finishes validation at or after the deadline rejects the whole upload with HTTP
408 before persistence; spool files are closed on success and failure. The check
does not interrupt an in-flight PDF parser. Invalid server settings return HTTP
503 rather than blaming the applicant's manifest.

## One-off browser migration

Export the existing version-2 dataset plus original PDFs to a private JSON file
`{"dataset": {...}, "files": {"document-id": "base64 PDF"}}`, then run explicitly:

```sh
python -m app.import_browser /absolute/path/to/browser-backup.json
```

Take a PostgreSQL backup first. This validates original SHA-256/page/size metadata
and imports IDs, ownership, criteria, batches, runs, corrections, decisions and
audit attribution in one transaction. Identical re-imports are idempotent;
conflicting existing applicants/PDFs/criteria fail and roll back. Initial seed
accounts/unowned courses can be adopted by their matching IDs. It is an explicit
migration, not a merge tool for two independently edited live datasets. Keep the
export outside Git. Opening the frontend never imports or resets browser data.

## Small API contract

| Endpoint | Behaviour |
| --- | --- |
| `GET /api/v1/health` | Confirms FastAPI is reachable; reports the mock assessment adapter's database/inference integration, not Qwen connectivity. |
| `POST /api/v1/mock/assessments` | Validates synthetic case/document references and read-only criteria context, then returns an assessment run. |
| `POST /api/v1/inference/probe` | Opt-in fixed synthetic text/JSON/image checks against the selected provider. Disabled by default; response names the provider. |
| `POST /api/v1/applications/{id}/documents` | Token-protected upload of one original PDF into an existing, owned application. |
| `GET /api/v1/applications/{id}/documents` | Token-protected metadata list; PDF bytes are not included. |
| `GET /api/v1/documents/{id}` | Token-protected download of the original PDF bytes. |

The mock assessment POST body contains `applicationId`, `criteria` (ID, version, weights,
thresholds, margin and entry rule), `documents` (IDs, types and page counts),
`grade`, `modelAvailable` and optional `parentRunId`. The frontend does **not**
send applicant names, tutor notes or PDF bytes. Course owners can edit numeric
criteria in the browser and save a new version. The endpoint uses the supplied
criteria context for that assessment; it does not store or activate criteria.

Only the six original `APP-2026-0142`–`APP-2026-0147` IDs, the three
`SAMPLE-CSML-01`–`SAMPLE-CSML-03` cases and matching
document references are supported. Offer, Reject, Further review, missing evidence
and simulated model failure/recovery are covered. Only known fixture grades have
scores; unsupported corrections return no fabricated assessment. Critical/missing
evidence takes precedence over thresholds. Values are examples, not UCL policy.
The earlier sample references `APP-2026-0148`–`APP-2026-0150` remain accepted for
browser datasets already saved with those references. New samples use the
separate `SAMPLE-CSML` namespace; ordinary uploaded applications are not fixtures.

Responses use the existing frontend `AssessmentRun` shape with
`evaluationSource: "fastapi-mock"` and `simulated: true`. Nullable scores remain
null. Results are computed synchronously and returned as `awaiting review` or
`failed`; there is no job queue or worker. The connected evaluation route saves returned
synthetic runs in PostgreSQL.

The endpoint is unauthenticated and intended only for local synthetic integration
tests. It exposes no applicant records, original PDFs or decision operations.
The connected routes above enforce token identity and ownership themselves;
the legacy synthetic endpoint does not grant access to records. CORS permits local development/preview origins;
override the comma-separated `UCL_CORS_ORIGINS` for a different local port.

## Document storage API

The document routes are disabled (404) until `DOCUMENT_API_TOKENS_FILE` is set in
the server environment or ignored `backend/.env`. This private JSON file maps
SHA-256 digests of random Bearer tokens to existing database user IDs. API tokens
are the frontend account credentials and are independent of Qwen/OpenAI keys. No client
`userId`, membership list or role claim establishes server identity.

Run the explicit database migrations first (`alembic upgrade head`). The API
does not migrate, seed, connect to or import the database at startup. Its database
engine is created lazily on the first authenticated document request and disposed
on shutdown. Missing/broken database configuration produces a sanitised 503;
there is no fallback storage or simulated upload result.

Create a local credential file outside the repository, for example by running
this once. It refuses to overwrite an existing file and prints the token once:

```sh
python - <<'PY'
import hashlib, json, os, secrets
from pathlib import Path

path = Path.home() / '.config/admissions-documents/tokens.json'
path.parent.mkdir(parents=True, exist_ok=True)
token = secrets.token_urlsafe(32)
descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
with os.fdopen(descriptor, 'w') as stream:
    json.dump({hashlib.sha256(token.encode()).hexdigest(): 'tutor-a'}, stream)
print(token)
PY
```

Then set `DOCUMENT_API_TOKENS_FILE=~/.config/admissions-documents/tokens.json` in
the existing backend `.env` and restart FastAPI. File permissions must be 600 or
stricter; symlinks, duplicate digests, plaintext token keys and malformed files
fail startup without printing their values. At most 100 digests are supported.
To revoke/rotate a token, change its digest mapping and restart the backend.
Account deactivation, tutor-role removal and programme ownership changes are
checked against PostgreSQL on every operation and take effect without a restart.

Every operation requires an **active tutor who owns the application's programme**
(`programmes.created_by`). Membership alone grants no access; admin permission
alone grants no access; an unowned programme grants no access. Tutors with both
roles can access their own programmes. Invalid tokens return 401; inactive,
missing or non-tutor accounts return 403; missing and inaccessible records return
the same 404. Use loopback for local tests and HTTPS for remote access.

The seed contains no applications and its example programmes are unowned. These
single-document routes require an existing database application. The connected
workspace routes create programmes/applicants and accept only authorised stored IDs. For a synthetic API test, explicitly create a dedicated owned
programme/application in the development database, for example after seeding:

```sql
INSERT INTO programmes (id, name, code, year, created_by)
VALUES ('document-api-demo', 'Document API demo', 'DOCUMENT-API-DEMO', '2026-27', 'tutor-a');
INSERT INTO applications (id, programme_id, candidate_reference, created_by)
VALUES ('document-api-demo-app', 'document-api-demo', 'SYNTHETIC-DOC-001', 'tutor-a');
```

Use the generated token as `DOCUMENT_API_TOKEN` in your local shell. Send one PDF
per POST as a raw `application/pdf` body, with `documentType` and a plain Unicode
PDF `filename` in the query. This is **not multipart or ZIP upload**:

```sh
curl --fail-with-body \
  -H "Authorization: Bearer ${DOCUMENT_API_TOKEN:?Set the generated token first}" \
  -H 'Content-Type: application/pdf' \
  --data-binary @/absolute/path/to/cv.pdf \
  'http://127.0.0.1:8000/api/v1/applications/document-api-demo-app/documents?documentType=cv&filename=cv.pdf'

curl --fail-with-body -H "Authorization: Bearer $DOCUMENT_API_TOKEN" \
  http://127.0.0.1:8000/api/v1/applications/document-api-demo-app/documents

curl --fail-with-body -H "Authorization: Bearer $DOCUMENT_API_TOKEN" \
  http://127.0.0.1:8000/api/v1/documents/DOCUMENT_ID --output downloaded.pdf
```

Successful uploads return 201, metadata and a `Location` download path. Metadata
contains `id`, `applicationId`, `documentType`, `filename`, `contentType`,
`sizeBytes`, `pageCount`, `sha256` and `uploadedAt`; list responses are arrays of
the same shape. Download returns `application/pdf`, an encoded attachment filename
and the original bytes. Document responses use `private, no-store`; listing and
denied downloads do not fetch the PDF blobs. Swagger `/docs` also exposes the
Bearer scheme and binary PDF request/response.

The server enforces 20 MiB per PDF, 1–100 pages per document and at most 100 pages
per application. It parses PDFs with pinned pypdf in a separate process, rejects
encrypted/unreadable files, calculates the hash/page count and retains the exact
uploaded bytes. Parsing has a ten-second deadline and an eight-second CPU limit;
Linux also imposes a 512 MiB process address-space limit. The body-read deadline
is 60 seconds and checks streamed bytes even without a Content-Length header.
At most two uploads run per backend process; extra concurrent uploads receive a
503 busy response before their bodies are read. The caller decides whether to retry.

All six document categories are supported. Singleton duplicates return 409;
references may repeat. Application-row locks serialize uploads before checking
the combined page total. Permissions are checked again after parsing and the
insert/commit is atomic. Invalid metadata/PDF/page totals return 422, size failures
413, wrong media types 415, interrupted bodies 400, body timeouts 408 and storage
or parser availability failures 503. Error details contain stable codes and
sanitised messages. PostgreSQL statements/locks have bounded waits. No request
invokes a model, saves an assessment or changes the browser's existing data.

The connected frontend and batch APIs use these stored documents. The
[full assessment worker](#full-assessment-workflow) processes approved synthetic
documents through a separate queued workflow. Interactive password/SSO login
remains a future milestone.

## Inference client and provider switch

`app/inference/client.py` provides the reusable async `InferenceClient.generate()` method.
It accepts a prompt, optional system prompt and one optional rendered PNG page;
JSON mode returns a parsed object. Every call builds separate messages. There is
no conversation history, agent workflow or scoring inside the client.

The FastAPI lifespan owns one pooled HTTP client and closes it on shutdown.
Startup makes no model request, so a stopped VM does not prevent FastAPI starting.
No configuration leaves the client unavailable; partial/invalid configuration
fails startup with a setting-specific error that does not print secrets.
Process environment overrides the known `backend/.env` file, independently of cwd.
The existing pinned HTTPX dependency is reused; no model or agent packages are needed.
Set `INFERENCE_PROVIDER=qwen` (the default) or `INFERENCE_PROVIDER=openai` in the
server environment or ignored `backend/.env`. Only the selected provider's key,
model and timeout settings are read. Startup does not choose a provider based on
which key is available, and failures never switch providers or silently spend
OpenAI credits. Provider changes require a backend restart, not a frontend switch.

After deploying the VM and opening its SSH tunnel, add these to your **existing,
ignored `backend/.env`**, preserving the database settings:

```dotenv
INFERENCE_PROVIDER=qwen
INFERENCE_PROBE_ENABLED=true
QWEN_BASE_URL=http://127.0.0.1:18000/v1
QWEN_MODEL=admissions-qwen
QWEN_API_KEY_FILE=~/.config/admissions-qwen/api.key
QWEN_TIMEOUT_SECONDS=90
```

The key file must contain the same Bearer API key configured on the vLLM server,
with mode 600 or stricter. The local VM deployment helper creates it during its
`init-secret` step; it is not part of this repository. Alternatively supply
`QWEN_API_KEY` in the server environment. Set exactly one key source and leave
the other empty. Never put the key in a frontend `VITE_*` setting. Leave URL/key
empty while preparing locally without a model. Restart FastAPI after
configuration changes.

For temporary OpenAI testing, use:

```dotenv
INFERENCE_PROVIDER=openai
INFERENCE_PROBE_ENABLED=true
OPENAI_MODEL=gpt-6-luna
OPENAI_TIMEOUT_SECONDS=90
# Set OPENAI_API_KEY in this ignored file, or set OPENAI_API_KEY_FILE instead.
```

OpenAI requests go only to `https://api.openai.com/v1`; Qwen's URL/key and any
`OPENAI_BASE_URL` variable do not redirect them. Supply exactly one of
`OPENAI_API_KEY` and `OPENAI_API_KEY_FILE`; key files require mode 600 or stricter.
The key needs permission to read models and create Chat Completions. This profile
uses GPT-6 Luna with `reasoning_effort=none`, at most 512 output tokens, and
`store=false`. Other model choices must support these parameters, vision and JSON
mode for all three probes. Tests use Chat Completions to exercise the same HTTP
contract as vLLM. OpenAI API usage consumes your API credits/billing; the key stays
on the backend. Only the fixed synthetic examples are sent by the probe.

The shared probe flag takes precedence over the old `QWEN_PROBE_ENABLED` setting.
The old flag remains supported for Qwen configurations that do not set the shared
flag; it cannot enable OpenAI probes. Merely adding an OpenAI key does not enable
OpenAI or make a request.

Without API credits, keep probes disabled and run `python -m pytest -q` instead.
It exercises both providers with fake responses and makes no paid API calls.
Actual OpenAI tests require usable API credits/billing and the configured key.

With FastAPI bound to `127.0.0.1:8000`, test through the backend:

```sh
curl --fail-with-body http://127.0.0.1:8000/api/v1/inference/probe \
  -H 'Content-Type: application/json' -d '{"mode":"text"}'
```

Repeat with `"mode":"json"` and `"mode":"image"`. Each checks `/v1/models` for the
served alias, then calls `/v1/chat/completions`. Text must return a known marker;
JSON must return a known object; image mode reads the bundled synthetic PNG and
checks its three facts. `status: "ok"` requires the corresponding check to pass.
Responses identify `provider` (`qwen` or `openai`) and the model that answered;
OpenAI may return the dated snapshot behind a requested alias. Qwen still requires
the configured served alias exactly. This proves connectivity and simple
instruction/image handling, not admissions quality. The PNG reuses the deployment
package's synthetic page.

The probe accepts only its mode, with no arbitrary prompts, model URLs, PDF uploads
or applicant IDs. It is an unauthenticated **local development diagnostic**;
keep the backend on loopback and set `INFERENCE_PROBE_ENABLED=false` after testing.
It neither calls the mock evaluator nor saves runs or scores. The existing frontend
continues using its current mock contract; `/health` does not probe the model.

The initial client limits are: combined system/user text at most
16,000 characters (not an exact token budget), output at most 512 tokens, one PNG
at most 2 MiB/1024 pixels per edge and responses at most 2 MiB. HTTPX phase timeouts
and a whole-request deadline bound waits. Context-length errors come from the
selected provider; these client limits do not prove every request fits Qwen's
8,192-token context. Qwen HTTP is restricted to a loopback tunnel; other hosts
require verified HTTPS. OpenAI uses its fixed official HTTPS endpoint.
Redirects and environment proxies are disabled. The client never retries a
generation request because a timed-out request might already have used GPU time.
The assessment specialists retry only busy or unreachable responses (twice, after
two and five seconds), never timeouts.
Raw upstream errors, request bodies and credentials are not logged or returned.
Truncated, empty, wrong-model or invalid-JSON results fail rather than falling back.

Errors return `detail.code` and `detail.message`: 404 for a disabled probe; 503 for
missing configuration/unreachable/busy/missing-model; 504 for timeouts; and 502
for rejected upstream credentials, HTTP errors, invalid/incomplete output or a
failed synthetic check. Invalid probe bodies return 422.
OpenAI credit, spend and usage-limit failures return 503 with
`INFERENCE_QUOTA_EXHAUSTED`, separately from temporary rate limits. They are not
retried, and only the bounded error code is inspected; raw provider error messages
are not exposed.

The default Python suite tests the wire contract with fake responses and a real
loopback HTTP fake server. It never connects to AWS or a real Qwen model, and
isolates both providers' environment/file configuration. Real GPU memory fit,
model output and the SSH connection still require live deployment acceptance checks.
The full synthetic assessment pilot below uses LangGraph and document extraction.
Calibration for real admissions evaluation remains a later milestone.

References: [vLLM chat API](https://docs.vllm.ai/en/latest/serving/online_serving/openai_compatible_server/),
[OpenAI Chat Completions](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create),
[GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna),
[HTTPX async clients](https://www.python-httpx.org/async/),
[HTTPX timeout semantics](https://www.python-httpx.org/advanced/timeouts/) and
[FastAPI lifespan](https://fastapi.tiangolo.com/advanced/events/).

## Where to find the code

```text
app/
  main.py          FastAPI wiring, lifespan, CORS and error responses
  auth/            Token loading and database permission checks
  workspace/       Accounts, programmes, criteria, applications, batches and snapshot
  documents/       Original PDF endpoints, storage and isolated validation
  assessments/     AI specialists, flow/jobs/worker, and review/ (runs, decisions, corrections)
  inference/       Model client, configuration and synthetic connection probe
  models/          SQLAlchemy tables and relationships
  dependencies.py  Bearer identity and lazy PostgreSQL sessions for HTTP routes
  transactions.py Shared transaction boundaries, timeouts and safe database errors
  api.py           Shared validation types and API errors
  audit.py         Write audit entries in the caller's transaction
  db.py            Database configuration, engine and ORM base
  seed.py          Explicit empty-dataset demo bootstrap
  import_browser.py  Explicit migration from a browser test-data export
alembic/           Versioned schema migrations
tests/             API/configuration tests and opt-in PostgreSQL integration tests
```

Start with the feature's `routes.py` and follow its call to the operation. For
example, `workspace/routes.py` hands applicant uploads to `workspace/uploads.py`
for multipart validation and to `workspace/applications.py` for the atomic save.
`assessments/review/routes.py` sends decisions to `assessments/review/service.py`, which
checks ownership and the current run before saving. The route modules load database
operations on demand so FastAPI can start and serve diagnostics without PostgreSQL.

Put assessment orchestration in `assessments/`. The model endpoint client
belongs in `inference/` and original PDF handling belongs in `documents/`.
The [assessment code map](app/assessments/README.md) lists the agent, shared and
orchestration folders. Each specialist owns its active prompt and rubric.
`assessments/flow/` owns the full graph and durable jobs; `assessments/shared/`
owns common contracts, extraction, evidence validation and section scoring.
The separate fixture evaluator remains available when the full pilot is disabled.

## English-test pilot

Use the pilot on a synthetic development database. With the pinned dependencies
installed, run `alembic upgrade head` and generate the sample from `backend/`:

```sh
python -m tests.english_test_browser_worker --write-fixture /tmp/synthetic-ielts.pdf
```

Set `ENGLISH_TEST_PILOT_PDF_SHA256` in the private backend `.env` to the
printed SHA-256 value. Restart FastAPI and start one worker with the same
database and Qwen configuration:

```sh
python -m app.assessments.english_test.worker
```

Open the private tunnel to Qwen using the project's deployment runbook. As the
owning tutor, upload the generated PDF under **English test
report**, then open **Review flag → Run English check**. The demo thresholds are
7.0 overall and 6.5 in every component, inclusive. The card displays the latest
check and its source page. Previous attempts are retained in PostgreSQL. For a
different deployed checkpoint, set `ENGLISH_TEST_MODEL_VERSION` to its pinned
revision in both processes so new results record the correct model.

The connected browser test uses a fake Qwen model by default. With the private
tunnel open and the guarded browser-test database configured, run the same
synthetic upload through Qwen from `frontend/`:

```sh
UCL_ENGLISH_TEST_LIVE=true npm run test:e2e:backend -- -g 'English test check'
```

On 21 November 2026 the live test passed against the Stockholm Qwen endpoint.
The synthetic report returned 7.0 overall with 7.5 listening, 7.0 reading,
6.5 writing and 7.0 speaking. The saved result was **Meets requirement** under
the demo rule. The browser reopened the result after refresh and reached the
original page through its source link.

## Full assessment workflow

The academic node also has an opt-in image-based path:
`ASSESSMENT_ACADEMIC_IMAGES=true` uses PDFium page images without PDF text
extraction or quote-substring checks. It saves typed academic facts, page/region
references and completion review notes, with crop retries for unreadable pages.
The other agents are unchanged. Keep the setting consistent between API and
worker and restart both after changing it; queued jobs pin the selected mode.
See the [academic image pilot guide](app/assessments/README.md#academic-page-image-pilot)
for the academic-only live preview and the limits of visual evidence validation.

`app/assessments/flow/orchestrator.py` runs the academic, CV, statement,
references and English nodes in parallel, then the scoring and summary nodes.
Each specialist receives its
relevant source pages and its own versioned LangChain prompt. Academic also
reads the application form when present. All references are routed to the
reference specialist. Model calls use the existing private Qwen client.

The four scored specialists read page text and rendered PNGs, verify quoted
evidence and assess their three demo rubric criteria. Extraction runs once per
page. A quote that does not match its page after Unicode and whitespace
normalisation is excluded and counted in the section's uncertainty note; the
section needs review only when no quote survives. The judge sees each verified
quote with up to 300 characters of surrounding page text, not the full pages.
Requests use vLLM structured output (`json_schema`) that limits criteria and
evidence IDs to valid values, and Pydantic still validates each reply. A rejected
reply gets one repair request that states the problem; a second rejection
becomes a review state. Absent evidence is level 0 and needs no citation; every
positive level needs a verified evidence ID. Python converts levels into
section scores, applies the saved course weights and evaluates its thresholds.
English eligibility is separate. Missing required evidence makes the total
unavailable and routes the application to review. The summary model sees the
validated findings. Python appends the computed score and applicable rule. A
summary that fails validation adds a non-critical flag and does not change the
score-based recommendation.

Each scored agent's demo criteria live in its own `rubric-v1.json`, alongside
`academic-v2.md`, `cv-v2.md`, `statement-v2.md` or `references-v2.md`. Version 2
prompts (5 December 2026) replaced version 1; commit `b547f53` holds version 1. Rubric levels
are explicitly numbered from zero through three. Shared capabilities and the
bundle version live in `shared/rubric-context-v1.json`. Judgements use bounded
explanations and verified source IDs. The stored programme name supplies course
context and the initial capability list is common across
courses. These defaults provide a complete pilot for later prompt calibration.

From `backend/`, generate the synthetic upload files and their allowed hashes:

```sh
python -m tests.full_assessment_preview --write-dir /tmp/synthetic-assessment
```

Set the printed hashes as `ASSESSMENT_PILOT_PDF_SHA256` in the private backend
`.env`. Apply `alembic upgrade head`, restart FastAPI and run one worker using
the same database, model version and private Qwen tunnel:

```sh
python -m app.assessments.flow.worker
```

Upload those PDFs in Add applicant. **Request evaluation** and **Re-run AI
evaluation** queue the workflow. Existing page polling shows progress and the
saved result. Score breakdown contains all four assessed sections. The worker
also processes standalone English checks so one process can serve both actions.

The job pins original PDF hashes, course criteria, model version and a digest
of the specialist prompts and rubrics. Duplicate submissions return the active
job. Interrupted jobs become visible failures after their lease expires and
can be retried. Reruns preserve prior assessments and tutor decisions. Reads
and mutations enforce active tutor ownership.

The full-assessment worker verifies the configured model connection before
evaluating a claimed job. An unavailable Qwen endpoint saves a retryable failed
job instead of a completed assessment. On SIGTERM, the worker cancels the current
assessment, records the interruption and closes its resources while PostgreSQL
remains available. Abrupt termination still relies on lease expiry for recovery.

This pilot supports up to twelve pages per document, sixteen pages per
specialist and 8,000 extracted characters per page. Pages without embedded text
are skipped and noted; a section with no such page, or a page over the text
bound, receives an explicit review state. General PDF upload limits still apply.

For a preview with simulated model responses:

```sh
python -m tests.full_assessment_preview
```

Add `--live` to call the configured Qwen endpoint with the built-in synthetic
documents. The complete workflow has model-transport, PostgreSQL and live Qwen
integration tests. Its specialist judgements still require calibration.
From `frontend/`, the connected browser test uses a simulated model and its
dedicated test database:

```sh
UCL_FULL_ASSESSMENT_TEST=true npm run test:e2e:backend -- -g 'full assessment flow'
```

With the private Qwen tunnel open, the same test can process its queued job
through the live model:

```sh
UCL_FULL_ASSESSMENT_TEST=true UCL_FULL_ASSESSMENT_LIVE=true npm run test:e2e:backend -- -g 'full assessment flow'
```

Both modes save `assessment-response.json` in the browser test's output folder.
The live test checks the returned scores against the saved course weights.

Verified on 25 November 2026 with all 391 backend tests, including the complete
PostgreSQL suite and targeted extraction and scoring checks. All 948 frontend
unit tests and 26 simulated-model browser workflows passed. Both the direct
preview and connected tutor workflow also passed against Qwen3.5-9B FP8 on the
existing AWS instance. The direct run
made eleven model calls in 74.15 seconds after model startup. The live browser
workflow uploaded six PDFs, queued the worker, saved all four section scores and
the overall summary, refreshed the result and opened the original English page.
An independent database check verified all seven returned section quotes against
the stored PDF pages, source hashes, workflow version, English bands and score
arithmetic. See the [saved synthetic response and verification report](validation/2026-11-25-qwen-full-assessment.json).

The live test exposed overlong model explanations and ambiguous rubric numbering;
the prompt now states the schema limit and every level has an explicit number.
Synthetic PDF lines are wrapped within the page bounds. These results establish
functional integration on simple synthetic documents. Held-out assessment quality,
scoring consistency and supervisor-approved rubrics remain to be evaluated.

The agent-folder refactor on the same date preserved all eleven model request
bodies, the complete fake-model result and the existing workflow fingerprint.
All 256 non-database tests and 136 PostgreSQL tests passed, including source
isolation, original CV page citations and active-asset versioning. The connected
full-assessment and standalone English browser workflows also passed with a fake
model and a disposable database. Ruff and whitespace checks passed. This refactor
used local verification; the live Qwen result above remains the earlier run with
the same prompt, rubric and request contents.

## Earlier English and CV pilot

The extraction-only two-agent workflow and its developer preview have been
retired in favour of the full assessment workflow above. There is one active
CV path, using `cv/cv-v2.md`, `cv/rubric-v1.json` and the shared specialist engine.

On 22 November 2026 the earlier live preview finished in 13.7 seconds after
Qwen was ready. All five IELTS bands matched and the result was Meets
requirement. The CV specialist returned verified project and work-experience
quotes from the two source pages. That result used `cv-evidence-v1`; it is a
historical result, separate from the full-flow validation on 25 November.

## PostgreSQL: start, migrate and seed

PostgreSQL is required by the connected frontend. The legacy synthetic probe can
still run without it. Install the pinned dependencies
as above, start Docker Desktop, and run the following **from `backend/`**:

```sh
cp .env.example .env
# Edit .env: replace change-me in POSTGRES_PASSWORD and both database URLs.
docker compose up -d --wait
alembic upgrade head
python -m app.seed
```

Fresh demo seeds use the illustrative module codes `COMP0001` and `COMP0002`.
The seed command preserves all existing database rows, including older labels;
these tables are still independent of browser demo persistence.

Keep `.env` private; it is ignored by Git. Only placeholders are committed.
`DATABASE_URL` uses `postgresql+psycopg://...`; process environment overrides the
backend `.env` file. Change `POSTGRES_PORT` and both URL ports together if 5432 is
occupied. The host binding stays on `127.0.0.1`. Changing an existing volume's
password in `.env` does not change PostgreSQL's saved credentials.

Docker uses the official `postgres:18.6` image with a readiness check. The named
volume `ucl-application-review_postgres_data` mounts at `/var/lib/postgresql`,
inside Docker's storage outside the OneDrive checkout. PostgreSQL 18 places its
cluster beneath that directory. No host database directory is mounted in the repo.
`docker compose down` stops/removes the container while retaining the volume;
`docker compose up -d --wait` recreates it with the same data. `down -v` destroys
the volume and is not part of normal startup or verification.

Migrations create eight domain tables plus Alembic's technical `alembic_version`.
FastAPI never creates tables, runs migrations or seeds data. SQLAlchemy models
describe database rows. Each feature's `schemas.py` defines its HTTP contracts.
New model instances receive UUID strings on insert; existing IDs such as
`tutor-a`, `programme-1` and `APP-2026-0143` are supported.

| Table | Purpose and key rules |
| --- | --- |
| `users` | Unique normalized email, at least one of tutor/admin, active flag. Both roles may be true. No passwords or sign-in implementation. |
| `programmes` | Named workspace, case-insensitive unique code, optional creator ownership. Names can repeat. |
| `programme_memberships` | Composite `(user_id, programme_id)` key; assignment and ownership are separate. |
| `applications` | Workspace, candidate reference and submitting tutor. Candidate references can repeat. Intake/batch and review_state JSONB preserve runs/corrections/decisions. |
| `upload_batches` | Intake-scoped uploads and immutable original batch metadata. |
| `rubrics` | Immutable per-course numeric criteria versions. |
| `audit_events` | Preserved actor/action/target/time attribution. |
| `documents` | Original `bytea` plus metadata. Six document categories; singleton types are unique per application and references may repeat. |

Database constraints enforce non-blank required labels, trimmed names/codes,
lowercase trimmed emails, foreign keys, document type, canonical PDF MIME type,
file sizes from one byte through 20 MiB, 1–100 pages, lowercase 64-character
hexadecimal hashes and exact stored byte length. Hashes are not unique. PDF
readability, calculating the true hash and the **combined 100-page application limit**
are enforced by the document upload service; the table checks do not parse PDF files.

### Document categories and migration

The document schema now matches the frontend's six categories:

| `document_type` | Documents per application |
| --- | --- |
| `transcript` | At most one |
| `cv` | At most one |
| `statement` | At most one |
| `application_form` | At most one |
| `english_test` | At most one |
| `reference` | Multiple, each with its own document ID |

Documents remain individual linked rows containing their original PDF bytes.
Original filenames are metadata, not identifiers; references can share filenames
or hashes. The database allows incomplete document sets. Readiness, PDF validation
and combined page limits are enforced by the upload/application service.

Migration `20261117_0002` expands the allowed types and replaces the old unique
constraint with a partial unique index of the same name,
`uq_documents_application_type`, excluding references. The separate full
`ix_documents_application_id` index covers all documents for application lookups
and deletion cascades. Existing IDs, bytes, metadata and timestamps are unchanged.
Run `alembic upgrade head` and `alembic check` explicitly after configuring the
database; FastAPI startup does not apply migrations.

Downgrade to `20261015_0001` restores the original three-category schema only when
all rows are transcript/CV/statement documents. It locks the document table and
refuses the downgrade if any application form, English test or reference exists.
It never deletes or relabels documents to make a downgrade succeed.
The schema migration itself adds no endpoints; the opt-in document API above now
provides file storage. Frontend persistence remains independent. The synthetic assessment HTTP
schemas and evaluator still support only their existing three-category fixtures.

Programme deletion cascades to memberships, applications and PDFs; application
deletion cascades to PDFs. Deleting a user removes memberships but is restricted
if they created a programme or submitted an application. Deactivation preserves
attribution. Foreign-key lookups have leading primary/unique or explicit indexes.
The document API requires an active tutor **and** programme ownership;
membership and admin status alone grant no applicant access.

The explicit seed inserts the same four frontend demo accounts (`tutor-a`,
`tutor-b`, `admin-a`, inactive `former-tutor`), two shared example programmes and
four memberships. Shared programmes have no creator. Applications/documents
start empty. If **any domain table** already contains data, seeding reports that
existing data was preserved and changes nothing, including edited names and
removed assignments. The empty check and inserts are locked and transactional.
These accounts are illustrative and do not enable backend sign-in.

Inspect the database using PostgreSQL's bundled client:

```sh
docker compose ps
docker compose exec postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```

Inside `psql`:

```sql
\dt
\d+ documents
SELECT id, name, is_tutor, is_admin, active FROM users;
SELECT id, name, code, created_by FROM programmes;
SELECT * FROM programme_memberships;
SELECT count(*) FROM applications;
SELECT count(*) FROM documents;
\q
```

For future schema changes, edit models, generate a migration with
`alembic revision --autogenerate -m "Describe change"`, review it, then run
`alembic upgrade head` and `alembic check`. Never replace migrations with
`Base.metadata.create_all()`. Downgrades remove data and belong in the test DB.

## PostgreSQL integration tests

Create the dedicated database once, then opt in explicitly:

```sh
docker compose exec postgres sh -c 'createdb -U "$POSTGRES_USER" ucl_application_review_test'
python -m pytest -q --run-postgres
python -m tests.verify_volume
```

`TEST_DATABASE_URL` in `.env` must name this database (or another dedicated name
ending `_test`). Both development and test URLs must be configured. The guard
refuses the development database even through another hostname, and rejects
non-test database names before any migration/truncation. An explicitly requested
but unreachable database fails the tests; it is not silently skipped. Tests own
the dedicated test dataset and must not run concurrently with other test writers.
They migrate/downgrade, truncate only the eight test tables, check schema/model parity,
exercise constraints and deletion, round-trip binary bytes, and verify seed
idempotence/rollback. They never clear the development database.

`tests.verify_volume` is a separate explicit check: it saves temporary PDF bytes
in the guarded test database, recreates the Compose container, confirms the bytes
survive and development row counts stay the same, then removes only its own test
rows. It verifies the named volume mount too. Run it after migrations/tests, with
no concurrent test writers. It recreates the container without deleting its volume.

Without `--run-postgres`, PostgreSQL tests skip and the HTTP/configuration tests
run without a database or Docker, even if `.env` is present. The mock health route
continues to report `database: "not configured"`: this describes its disconnected
HTTP adapter, not Docker/PostgreSQL health.

## Checks

With the virtual environment activated:

```sh
cd backend
python -m pytest -q
ruff check .
ruff format --check .
```

The real HTTP browser test starts its own FastAPI/Vite servers on ports 8001/5174:

```sh
cd frontend
npm run test:e2e:backend
```

The test's `python3` must have these dependencies; alternatively set
`UCL_BACKEND_PYTHON` to the virtual environment's Python executable. It verifies
the HTTP response, visible result, refresh, original PDF citation navigation,
accessibility and an unavailable-backend error. Existing unit tests run without a
backend; both browser suites now use disposable PostgreSQL fixtures.
Set distinct DATABASE_URL and TEST_DATABASE_URL values before either browser suite;
the latter must end in `_test`. Their CLI setup refuses development URLs before
resetting/migrating the test database. Never run database suites concurrently.

Verified on 5 December 2026 for worker and upload safeguards: **405 Python tests
passed**, including all opt-in PostgreSQL tests in a disposable PostgreSQL 18.6
container. Tests cover SIGTERM cleanup, interrupted-job persistence, unavailable
Qwen preflight, inclusive upload deadlines, spool-file cleanup, invalid server
configuration and non-destructive seeding. Ruff lint/format and whitespace checks
passed. Model responses were fake; no live inference or development database
changes were needed.

Verified on 17 November 2026 for the document API: **330 Python tests passed**
against the exact staged code, including all opt-in PostgreSQL integration tests
in a disposable PostgreSQL 18.6 container. Coverage includes real upload/list/
download round trips, all six categories, hashed-token identity, active tutor and
ownership checks, immediate role/ownership changes, invalid/encrypted PDFs,
streamed size limits, commit rollback, concurrent page/uniqueness enforcement,
metadata-only reads, startup isolation and resource cleanup. All three existing
FastAPI browser workflows and Ruff lint/format/whitespace checks passed. No model
calls were made; development data and browser persistence were preserved.

Verified on 17 November 2026 for the document schema: **254 Python tests passed**,
including **80 PostgreSQL integration tests**, using a disposable PostgreSQL 18.6
container and a dedicated test database. Checks cover all six document types,
singleton uniqueness, multiple references, binary round trips, reference deletion
cascades, full/partial indexes and schema/model parity. Legacy rows survive
downgrade/upgrade unchanged; downgrades with new document categories fail without
changing rows or the schema. Ruff lint/format and whitespace checks passed.
Development data and browser storage were not modified; upload/download endpoints
and frontend database integration remain unimplemented.

Verified on 16 November 2026 for the provider switch: **174 Python tests passed**,
with **57 opt-in PostgreSQL tests skipped**. The suite covers both request formats,
separate keys and configuration, provider-identifying probe responses, OpenAI
snapshot aliases, exhausted-credit/spend-limit errors and absence of automatic
provider fallback. All model responses came from fake transports or the loopback
fake server; **no paid OpenAI API calls were made**. Ruff lint/format and whitespace
checks and all three existing FastAPI browser workflows passed. Actual OpenAI
responses still require a funded API account. The later AWS pilot verified Qwen
through the FastAPI probe.

Verified on 13 November 2026 for the Qwen client milestone: **144 Python tests
passed**, with **57 opt-in PostgreSQL tests skipped**. The suite includes actual
loopback HTTP requests to a fake vLLM server, independent message contexts,
text/image/JSON serialization, configuration/key handling, model alias checks,
HTTP/timeout/oversize/truncated/invalid-result failures and client cleanup. Real
Qwen inference and PostgreSQL were not exercised. The existing three FastAPI
browser workflows passed on desktop/mobile, including service-health recovery,
assessment persistence and disconnection. Ruff lint/format and whitespace checks
passed using the committed Python dependencies. A matching Playwright headless
browser was installed in the temporary cache; no dependency pins were changed.
The pinned Starlette TestClient emits one upstream HTTPX deprecation warning.

Verified on 15 October 2026: 102 Python tests passed with real PostgreSQL 18.6,
including the existing API tests. Migrations upgraded/downgraded in the test DB;
`alembic check` found no model/schema differences. Container recreation preserved
PDF bytes and all development row counts. Ruff lint/format and dependency checks
passed. At that milestone, the default suite ran 45 tests and skipped the 57
opt-in PostgreSQL tests.

The frontend is unchanged in this milestone. Its previous 14 October checks
covered 337 unit tests, eight demo browser workflows and two HTTP browser checks;
see the [frontend verification record](../frontend/VERIFICATION.md).

The scaffold uses FastAPI's documented [response models](https://fastapi.tiangolo.com/tutorial/response-model/),
[dependencies](https://fastapi.tiangolo.com/tutorial/dependencies/),
[CORS middleware](https://fastapi.tiangolo.com/tutorial/cors/) and
[TestClient workflow](https://fastapi.tiangolo.com/tutorial/testing/).
The storage foundation follows the [SQLAlchemy ORM guide](https://docs.sqlalchemy.org/en/21/orm/quickstart.html),
[Alembic migration tutorial](https://alembic.sqlalchemy.org/en/latest/tutorial.html)
and [official PostgreSQL image layout](https://github.com/docker-library/docs/blob/master/postgres/README.md#pgdata).

## Connected PostgreSQL verification — 17 November 2026

The frontend now uses PostgreSQL through the authenticated workspace API. The
existing browser test data was explicitly migrated after a database backup:
four accounts, three programmes, nine applications, 25 original PDFs, three
rubrics, four batches and 19 audit events. All PDF hashes and application
histories matched the source; the browser database was left untouched. Private
backup files and token credentials are outside Git.

All 343 backend tests pass, including isolated PostgreSQL migration/model parity,
atomic upload/batch rollback, ownership isolation, original-byte round trips,
criteria concurrency, last-admin protection, import idempotence/conflict rollback
and persisted correction/decision histories. Ruff lint/format pass. The frontend
passes 942 unit tests plus 21 main and three API-recovery browser workflows using
disposable PostgreSQL with IndexedDB disabled. New uploads remain unassessed;
no Qwen/OpenAI calls or AWS resources were used.

## Specialist thinking experiment

Set `QWEN_JUDGEMENT_THINKING=true` to opt in to bounded specialist judgement
thinking. See [the assessment code guide](app/assessments/README.md#optional-judgement-thinking)
for the required vLLM parser, generation limits, provenance and restart behavior.
Extraction and eligibility rules are unchanged.
