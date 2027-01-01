# FastAPI backend, inference client and PostgreSQL foundation

The React frontend now uses authenticated FastAPI routes and PostgreSQL for all
business records and original PDFs. People sign in with a password and a
server-side session establishes identity; active tutor ownership protects applications, evidence and decisions.
The browser retains only interface preferences and an HttpOnly session cookie.

For the separate AWS app VM, production containers, private Qwen tunnel,
operator commands and cost checkpoint, see the
[hosted demo runbook](../deploy/app/RUNBOOK.md). Its local acceptance suite uses
an isolated PostgreSQL volume and a fake model. The deployed AWS workflow and
independent app/GPU shutdown limits have separate dated evidence in the
[deployment verification guide](../deploy/app/VERIFICATION.md).

The database stores immutable criteria, batches, accounts, applications and review
history alongside PDF `bytea`. Synthetic examples can be re-evaluated. The
full assessment reads any uploaded applicant's PDFs through academic,
CV, statement, reference and English specialists. It saves four section scores,
an overall summary and separate English eligibility. UCL single sign-on
remains future work.

The live inference probe passed for text, JSON and a synthetic image against Qwen
on AWS via the private SSH tunnel. The
[inference configuration](#inference-client-and-provider-switch) describes the
local endpoint and API key settings.

## Where to find the code

```text
app/
  main.py          FastAPI wiring, lifespan and error responses
  auth/            Sign-in, sessions, passwords, central admin command and permission checks
  workspace/       Accounts, programmes, criteria, applications, batches and all reads
  status/          Public health check and the administrator's service status
  documents/       Original PDF endpoints, storage and isolated validation
  assessments/     AI specialists, flow/jobs/worker, and review/ (runs, decisions, corrections)
  inference/       Model client, call records, configuration and synthetic connection probe
  experiments/     Compare assessment workflows over a dataset, outside the database
  models/          SQLAlchemy tables and relationships
  dependencies.py  Session identity and lazy PostgreSQL sessions for HTTP routes
  transactions.py Shared transaction boundaries, timeouts and safe database errors
  api.py           Shared validation types and API errors
  settings.py      Read backend/.env and the environment
  error_log.py     Describe errors for the log without applicant data
  audit.py         Write audit entries in the caller's transaction
  db.py            Database configuration, engine and ORM base
  seed.py          Explicit empty-dataset demo bootstrap
  import_browser.py  Explicit migration from a browser test-data export
alembic/           Versioned schema migrations
experiments/       Committed synthetic experiment cases (no applicant data)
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
The separate fixture evaluator scores the built-in samples when no Qwen connection is configured.

## Start

Use Python 3.11 or newer. From the project root:

```sh
python3 -m venv /tmp/ucl-backend-venv
source /tmp/ucl-backend-venv/bin/activate
pip install -r backend/requirements-dev.txt
cd backend
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

The virtual environment is outside the OneDrive project. `requirements.txt`
pins what the server needs, and `requirements-dev.txt` adds the test tools.

- Health: <http://127.0.0.1:8000/api/v1/health>
- Interactive API documentation: <http://127.0.0.1:8000/docs>
- OpenAPI contract: <http://127.0.0.1:8000/openapi.json>

First configure/migrate PostgreSQL and set up the
[central administrator](#accounts-and-sign-in). Start the
frontend in another terminal with `cd frontend && npm run dev`. Vite proxies `/api`
to port 8000 by default; set `UCL_BACKEND_URL` for another address.

## Connected workspace API

All routes below require a signed-in session. Requests without a cookie fail before
database access. Never trust a client
userId, role or membership list. Admins can manage accounts but receive no other
tutor's application/document data. All modifications commit before success.

| Route | Purpose |
| --- | --- |
| `GET /api/v1/me`, `GET /api/v1/accounts` | The signed-in account; every account, for administrators |
| `GET /api/v1/programmes` | The tutor's courses and the intakes that have applicants |
| `GET /api/v1/programmes/{id}/criteria`, `.../batches`, `GET /api/v1/batches/{id}` | Criteria versions and numbered upload batches |
| `GET /api/v1/programmes/{id}/applications` | Applicant list with only the latest score and decision |
| `GET /api/v1/applications/{id}` | One applicant with every run, correction, decision and document record; no PDF bytes |
| `GET /api/v1/service-status` | Model, worker and queue state, for administrators |
| `POST /api/v1/programmes` | Create a privately owned course and initial criteria |
| `PUT /api/v1/programmes/{id}/criteria` | Optimistic, immutable numeric criteria version |
| `POST /api/v1/accounts`, `PUT /api/v1/accounts/{id}` | Admin account changes; the central administrator is protected |
| `POST /api/v1/programmes/{id}/applications` | Multipart applicant manifest plus original PDF parts. Queues the applicant's assessment when Qwen is configured. |
| `POST /api/v1/programmes/{id}/batches` | Multipart batch manifest plus original PDF parts; one transaction. Queues every applicant's assessment, in upload order, when Qwen is configured. |
| `DELETE /api/v1/applications/{id}` | Confirmed owner deletion and cascading originals |
| `POST /api/v1/applications/{id}/evaluations` | Queue a full assessment with HTTP 202 when Qwen is configured. Otherwise evaluate a supported synthetic presentation fixture, or return 503. |
| `POST /api/v1/applications/{id}/english-test-checks` | Queue an English-test check. Returns 202 and the active job ID and status, or 503 when Qwen is not configured. |
| `POST /api/v1/applications/{id}/corrections` | Save a corrected fact with its section, source and reason, and queue that section's agent (202). See [Correcting a fact](#correcting-a-fact). |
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
| `GET /api/v1/health` | Confirms only that FastAPI is running. Administrators use `/service-status` for everything else. |
| `POST /api/v1/mock/assessments` | Validates synthetic case/document references and read-only criteria context, then returns an assessment run. |
| `POST /api/v1/inference/probe` | Opt-in fixed synthetic text/JSON/image checks against the selected provider. Disabled by default; response names the provider. |
| `POST /api/v1/applications/{id}/documents` | Signed-in upload of one original PDF into an existing, owned application. |
| `GET /api/v1/applications/{id}/documents` | Signed-in metadata list; PDF bytes are not included. |
| `GET /api/v1/documents/{id}` | Signed-in download of the original PDF bytes. |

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
The connected routes above enforce session identity and ownership themselves;
the legacy synthetic endpoint does not grant access to records.

## Accounts and sign-in

People sign in with an email and password. The code is in `app/auth/`; permission
checks for each record stay in the features and run on every request.

**Set up the central administrator once per database**, after the migrations. The
command asks for the password, or reads one line from standard input:

```sh
python -m app.auth.central_admin --email you@example.org --name "Your name"
# Forgotten password:
python -m app.auth.central_admin --email you@example.org --reset-password
```

If the email already has an account, that account becomes the central administrator.
There is exactly one, enforced by the database. Nobody can deactivate or demote it in
the app, and only this command can create it or reset its password.

| Endpoint | Behaviour |
| --- | --- |
| `POST /api/v1/auth/sign-in`, `/sign-out` | Start or end a server session |
| `GET /api/v1/auth/session` | The signed-in account |
| `POST /api/v1/auth/password` | Change your password; every other session ends |
| `POST /api/v1/auth/registrations` | Public account request, stored as a pending tutor |
| `POST`, `DELETE /api/v1/accounts/{id}/approval` | Admin approves a request, or rejects and deletes it |
| `POST /api/v1/accounts/{id}/temporary-password` | Admin issues a temporary password, returned once |

- **Administrators.** Any administrator can approve requests and manage tutors. Only the
  central administrator can create, change or deactivate another administrator.
- **Requests.** The reply is the same when the email is already known. At most 100
  requests can wait. There is no email service, so addresses are not verified:
  administrators must check who the person is before approving.
- **Temporary passwords.** Creating an account or resetting one returns a temporary
  password. It works for 72 hours and must be replaced before anything else is allowed.
  Accounts made before passwords existed, including seeded ones, need one too.
- **Passwords.** 8 to 128 characters with at least one letter, one number and one special
  character. The [zxcvbn](https://github.com/dwolfhub/zxcvbn-python) library refuses
  passwords it scores below 2 of 4, such as common passwords, keyboard rows and the
  person's own name. Stored as Argon2id (19 MiB, two passes); at most four are hashed at once.
- **Sessions.** The browser holds a random value in an HttpOnly, Secure, SameSite=Strict
  cookie. PostgreSQL stores only its SHA-256 digest. A session ends after 1 hour without
  requests or 12 hours in total, and at once on deactivation or a password reset. Open
  screens poll, so the website itself signs people out after 30 minutes without activity.
- **Guessing.** After five attempts an email address is paused for a minute, doubling to 15
  minutes. This applies to unknown addresses too. Limits per IP address are not
  implemented here; add them at the reverse proxy or CloudFront for a public deployment.
- **Same origin.** The website and `/api` must share one address. There is no CORS access,
  and changes sent from another site are refused. Production must use HTTPS and forward
  the original `Host`. Plain HTTP works only on this computer.

Earlier versions used access tokens from `DOCUMENT_API_TOKENS_FILE`. That setting is no
longer read and those tokens no longer work.

## Document storage API

Run the explicit database migrations first (`alembic upgrade head`). The API
does not migrate, seed, connect to or import the database at startup. Its database
engine is created lazily on the first authenticated document request and disposed
on shutdown. Missing/broken database configuration produces a sanitised 503;
there is no fallback storage or simulated upload result.

Account deactivation, tutor-role removal and programme ownership changes are
checked against PostgreSQL on every operation and take effect without a restart.

Every operation requires an **active tutor who owns the application's programme**
(`programmes.created_by`). Membership alone grants no access; admin permission
alone grants no access; an unowned programme grants no access. Tutors with both
roles can access their own programmes. Missing or ended sessions return 401; inactive,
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

Sign in first; curl keeps the session cookie in a private file, and the `Origin` header
stands in for the website. Send one PDF per POST as a raw `application/pdf` body, with
`documentType` and a plain Unicode
PDF `filename` in the query. This is **not multipart or ZIP upload**:

```sh
JAR="$(mktemp)"
read -rs PASSWORD
printf '{"email":"tutor@demo.ucl.local","password":"%s"}' "$PASSWORD" |
  curl --fail-with-body --cookie-jar "$JAR" -H 'Origin: http://127.0.0.1:8000' \
  -H 'Content-Type: application/json' --data-binary @- \
  http://127.0.0.1:8000/api/v1/auth/sign-in

curl --fail-with-body --cookie "$JAR" -H 'Origin: http://127.0.0.1:8000' \
  -H 'Content-Type: application/pdf' \
  --data-binary @/absolute/path/to/cv.pdf \
  'http://127.0.0.1:8000/api/v1/applications/document-api-demo-app/documents?documentType=cv&filename=cv.pdf'

curl --fail-with-body --cookie "$JAR" \
  http://127.0.0.1:8000/api/v1/applications/document-api-demo-app/documents

curl --fail-with-body --cookie "$JAR" \
  http://127.0.0.1:8000/api/v1/documents/DOCUMENT_ID --output downloaded.pdf
```

Successful uploads return 201, metadata and a `Location` download path. Metadata
contains `id`, `applicationId`, `documentType`, `filename`, `contentType`,
`sizeBytes`, `pageCount`, `sha256` and `uploadedAt`; list responses are arrays of
the same shape. Download returns `application/pdf`, an encoded attachment filename
and the original bytes. Document responses use `private, no-store`; listing and
denied downloads do not fetch the PDF blobs. Swagger `/docs` also exposes the
binary PDF request/response.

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
[full assessment worker](#full-assessment-workflow) processes uploaded
documents through a separate queued workflow. UCL single sign-on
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
It neither calls the mock evaluator nor saves runs or scores.

The initial client limits are: combined system/user text at most
16,000 characters (not an exact token budget), output at most 512 tokens, one PNG
at most 2 MiB/1024 pixels per edge and responses at most 2 MiB. HTTPX phase timeouts
and a whole-request deadline bound waits. Context-length errors come from the
selected provider; these client limits do not prove every request fits Qwen's
8,192-token context. Qwen HTTP is restricted to a loopback tunnel; other hosts
require verified HTTPS. OpenAI uses its fixed official HTTPS endpoint.
Redirects and environment proxies are disabled. Requests wait in the client's own queue, outside every deadline, because the pinned
vLLM service answers one at a time (`--max-num-seqs 1`). `QWEN_MAX_PARALLEL_REQUESTS`
(default 1, at most 4) must match that server setting. A request that allows more than
512 output tokens gets a deadline of at least 30 seconds plus one second per 16 tokens;
December's live runs wrote about 20 tokens a second. The client never retries a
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
The full assessment below uses LangGraph and document extraction.
Calibration for real admissions evaluation remains a later milestone.

References: [vLLM chat API](https://docs.vllm.ai/en/latest/serving/online_serving/openai_compatible_server/),
[OpenAI Chat Completions](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create),
[GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna),
[HTTPX async clients](https://www.python-httpx.org/async/),
[HTTPX timeout semantics](https://www.python-httpx.org/advanced/timeouts/) and
[FastAPI lifespan](https://fastapi.tiangolo.com/advanced/events/).

## English test check

Use a synthetic development database for this example. With the pinned dependencies
installed, run `alembic upgrade head` and generate the sample from `backend/`:

```sh
python -m tests.english_test_browser_worker --write-fixture /tmp/synthetic-ielts.pdf
```

Set the [Qwen connection](#inference-client-and-provider-switch) in the private
backend `.env`. Restart FastAPI and start one worker with the same database and
Qwen configuration:

```sh
python -m app.assessments.flow.worker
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

The four scored specialists read page text and rendered PNGs, verify quoted evidence and
assess their three demo rubric criteria. Extraction runs once per page. A quote must match
its page's embedded text (`shared/quotes.py`). Spacing, punctuation and capitals may
differ, because PDF text often has stray or missing spaces, but letters, numbers and
grades may not. The saved evidence is always the page's own wording. A quote cut off at
the length limit may lose its last word. Any other quote is excluded and counted in the
section's uncertainty note; the section needs review only when no quote survives, which
also happens when a PDF's text is unreadable although the page looks normal. An overall
percentage is accepted (`shared/grades.py`) when the page prints its sign after the number
or in the heading beside it, such as `Average (%) 71.5`, or when a label such as `Weighted
average` or `WAM` directly precedes a number from 50 to 100 with no other scale and no sign
that it covers only part of the degree. Any other overall grade gets one repair request. If
it still cannot be confirmed, it is left blank, the section keeps its score, and a critical
`ACADEMIC_GRADE_UNCONFIRMED` flag asks the tutor to check it. The section loses its score
if a judgement's reason relies on a grade the source does not print. Up to two pages that time out or return unusable
replies are also counted and skipped. The section keeps its score, and a critical
`*_PAGES_UNREAD` flag sends the application to Further review. The judge sees each
verified quote with up to 300 characters of surrounding page text, not the full pages.
Requests use vLLM structured output (`json_schema`) that limits criteria and evidence IDs
to valid values, and Pydantic still validates each reply. A rejected reply gets one repair
request that states the problem; a second rejection becomes a review state. Absent
evidence is level 0 and needs no citation; every positive level needs a verified evidence
ID. Python converts levels into section scores, applies the saved course weights and
evaluates its thresholds. English eligibility is separate and uses the same retry and
repair steps. Missing required evidence makes the total unavailable and routes the
application to review. The summary model sees the validated findings. Python appends the
computed score and applicable rule. A summary that fails validation adds a non-critical
flag and does not change the score-based recommendation.

Each scored agent's demo criteria live in its own `rubric-v1.json`, alongside
`academic-v2.md`, `cv-v2.md`, `statement-v2.md` or `references-v2.md`. Version 2
prompts (5 December 2026) replaced version 1; commit `b547f53` holds version 1. Rubric levels
are explicitly numbered from zero through three. Shared capabilities and the
bundle version live in `shared/rubric-context-v1.json`. Judgements use bounded
explanations and verified source IDs. The stored programme name supplies course
context and the initial capability list is common across
courses. These defaults are a starting point for later prompt calibration.

Every uploaded applicant is queued for assessment once the API and the worker both have the
[Qwen connection settings](#inference-client-and-provider-switch). There is no list of
approved files, so upload only documents that may be sent to that Qwen server. The API
uses the settings to decide whether to queue work; only the worker sends documents.
Without them, the built-in samples keep their scripted results and other applicants
receive a clear "AI model is not connected" error.

From `backend/`, generate synthetic upload files to try it:

```sh
python -m tests.full_assessment_preview --write-dir /tmp/synthetic-assessment
```

Apply `alembic upgrade head`, restart FastAPI and run one worker using
the same database, model version and private Qwen tunnel:

```sh
python -m app.assessments.flow.worker
```

Upload those PDFs in Add applicant, or a ZIP of applicant folders. The upload itself
queues every applicant, in upload order. **Re-run AI evaluation** queues one again, and
**Request evaluation** queues an applicant that was uploaded before a model was connected. Existing page polling shows progress and the
saved result. Score breakdown contains all four assessed sections. The worker
also processes standalone English checks, taking one check between assessments so a
quick check never waits for the whole queue.

The job pins original PDF hashes, course criteria, model version and a digest
of the specialist prompts and rubrics. Duplicate submissions return the active
job. Interrupted jobs become visible failures after their lease expires and
can be retried. Reruns preserve prior assessments and tutor decisions. Reads
and mutations enforce active tutor ownership.

The worker checks the model connection before it takes a job. While Qwen is off, every
applicant stays queued and the worker looks again every ten seconds. If the model is lost
during an assessment, or the worker is stopped with SIGTERM, that job returns to its
place in the queue instead of saving an incomplete result. `assessment_jobs.attempts`
(migration `20261229_0008`) counts each start; after three, the job finishes with whatever
it has, or fails, so one applicant cannot hold up the queue. Abrupt termination still
relies on lease expiry, which marks the job failed.
If the database is unavailable when an assessment finishes, the worker keeps the result
and tries to save it for about two minutes. Its log names each job, and describes errors
by type, code and line number without quoting applicant data.

Each job saves its model calls in `assessment_jobs.model_calls` (migration
`20261227_0006`): agent, stage, page, tokens, queue and model seconds, error code and
raw reply. They are applicant data, are deleted with the application and are never
returned by the API. The run's `provenance.usage` holds totals only, and
`provenance.servedModel` holds the checkpoint name reported by vLLM. An assessment may
run for 30 minutes and its lease lasts 35, because its calls run one after another.

An assessment supports up to twelve pages per document, sixteen pages per
specialist and 8,000 extracted characters per page. Pages without embedded text
are skipped and noted; a section with no such page, or a page over the text
bound, receives an explicit review state. General PDF upload limits still apply.

### Correcting a fact

When documents conflict or the AI misreads something, the tutor corrects the fact on
the review page: a grade, university, award or anything else in the four scored
sections. The request holds the `section`, the AI's `original` reading (`null` when it
missed the fact), the corrected `value`, the source page and a reason.

- The correction and its new run are saved together. Only that section's agent runs
  again, then Python recalculates the overall score and Qwen rewrites the summary. Other
  sections and the English result are carried over unchanged.
- If the documents, criteria, model or prompts changed since the last run, every section
  runs again, because the saved scores no longer match them.
- The agent reads the pages again. The replaced reading is removed from its evidence and
  the corrected fact is added with its own ID, under the rules in
  `shared/prompts/corrections-v1.md`. The tutor's reason and account are not sent.
- Later runs keep applying every current correction. Correcting a corrected fact replaces
  the earlier one. A section holds at most eight.
- The agent still chooses the rubric level, so a corrected fact may leave the score as it was.
- A section whose pages have no readable text still needs manual review; corrected facts
  alone do not produce a score. English test results cannot be corrected yet.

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

Migrations create the domain tables, `user_sessions` and `sign_in_throttles`, plus Alembic's technical `alembic_version`.
FastAPI never creates tables, runs migrations or seeds data. SQLAlchemy models
describe database rows. Each feature's `schemas.py` defines its HTTP contracts.
New model instances receive UUID strings on insert; existing IDs such as
`tutor-a`, `programme-1` and `APP-2026-0143` are supported.

| Table | Purpose and key rules |
| --- | --- |
| `users` | Unique normalized email, at least one of tutor/admin, active flag. Both roles may be true. Argon2id password hash, pending flag and at most one central administrator. |
| `user_sessions` | SHA-256 digest of each session cookie, last use and expiry. Deleted with the user. |
| `sign_in_throttles` | Attempt count and pause per SHA-256 digest of the typed email. |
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
Seeded accounts have no password: set up the central administrator, who can then issue
temporary passwords.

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

The scaffold uses FastAPI's documented [response models](https://fastapi.tiangolo.com/tutorial/response-model/),
[dependencies](https://fastapi.tiangolo.com/tutorial/dependencies/) and
[TestClient workflow](https://fastapi.tiangolo.com/tutorial/testing/).
The storage foundation follows the [SQLAlchemy ORM guide](https://docs.sqlalchemy.org/en/21/orm/quickstart.html),
[Alembic migration tutorial](https://alembic.sqlalchemy.org/en/latest/tutorial.html)
and [official PostgreSQL image layout](https://github.com/docker-library/docs/blob/master/postgres/README.md#pgdata).

## Comparing workflows

`python -m app.experiments.run` assesses every case in a dataset with one or more
workflows. It uses no database and saves results to a private folder:

```sh
python -m app.experiments.run --dataset experiments/dev-v1 --output ~/fyp-results/dev-1 \
  --variant multi-agent --variant single-agent --repeats 3
```

This checks the dataset and prints the plan. Add `--live` to call the configured Qwen
endpoint, and `--max-minutes 100` to stop starting assessments before the GPU's time
limit. Run the same command again to continue; finished assessments are skipped. A
folder accepts only one dataset version, model, prompt version and set of variants.

| Variant | Workflow |
|---|---|
| `multi-agent` | The application's specialists, reading page text with each page image |
| `multi-agent-images` | The same, with the academic page-image reader |
| `single-agent` | One agent reads every page, then judges all four sections in one reply |

The single agent has the same specialist guidance, shared rules, rubrics, page limits,
quote checks, English check, summary and Python scoring. An application does not fit in
Qwen's 8,192-token context, so it also reads page by page. Its single judgement holds
less evidence: surrounding text is dropped first, then later quotes, and the results
count what was omitted. It cannot be selected in the application.

With thinking off, Qwen runs at temperature 0. The first live repeat gave the same
rubric levels every time, so more cases are worth more than more repeats.

`results.csv` has one row per assessment, `summary.md` compares variants and `runs/`
holds raw replies. `python -m app.experiments.report` rebuilds the summaries offline.
Never commit a results folder.

`experiments/dev-v1` has six synthetic cases for developing prompts. Its expected
answers are drafts that no admissions tutor has reviewed, so agreement with them is
not evidence of admissions accuracy. Keep separate held-out cases for final results.
For PDFs outside the repository, make a folder with the same `dataset.json`, set
`split` to `private` and `synthetic` to `false`, and give each document a `file` path
instead of `pages`. The `expected` block is optional.

## Specialist thinking experiment

Set `QWEN_JUDGEMENT_THINKING=true` to opt in to bounded specialist judgement
thinking. See [the assessment code guide](app/assessments/README.md#optional-judgement-thinking)
for the required vLLM parser, generation limits, provenance and restart behavior.
Extraction and eligibility rules are unchanged.

Dated verification results and retired pilots are kept in
[docs/verification/backend-history.md](../docs/verification/backend-history.md).
