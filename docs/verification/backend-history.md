# Backend verification history

Dated evidence moved out of `backend/README.md`. These are records of earlier runs, not
current status; re-run the checks in the backend README before relying on them.

## Live English-test check — 21 November 2026

On 21 November 2026 the live test passed against the Stockholm Qwen endpoint.
The synthetic report returned 7.0 overall with 7.5 listening, 7.0 reading,
6.5 writing and 7.0 speaking. The saved result was **Meets requirement** under
the demo rule. The browser reopened the result after refresh and reached the
original page through its source link.

## Live full-assessment validation — 25 November 2026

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
arithmetic. See the [saved synthetic response and verification report](../docs/verification/2026-11-25-qwen-full-assessment.json).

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

## Test-suite verification log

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
see the [frontend verification record](frontend-history.md).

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

## Retired: earlier English and CV pilot

The extraction-only two-agent workflow and its developer preview have been
retired in favour of the full assessment workflow above. There is one active
CV path, using `cv/cv-v2.md`, `cv/rubric-v1.json` and the shared specialist engine.

On 22 November 2026 the earlier live preview finished in 13.7 seconds after
Qwen was ready. All five IELTS bands matched and the result was Meets
requirement. The CV specialist returned verified project and work-experience
quotes from the two source pages. That result used `cv-evidence-v1`; it is a
historical result, separate from the full-flow validation on 25 November.
