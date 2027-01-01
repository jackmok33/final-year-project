# Project context for agents

Last reviewed: 9 December 2026. Applies to this project and its subdirectories.
Read this guide before editing, then inspect the relevant source. Newer user
instructions take precedence. Keep this file focused on current conventions;
verification history belongs in the maintained guides below.

## Product and implemented boundaries

**Admission Review System** is a final-year project for human review of
postgraduate applications. Tutors inspect evidence and record final decisions.
Example courses, rubrics and synthetic assessments are not UCL admissions policy.
The intended evaluators return structured evidence; deterministic code owns
scoring/recommendation routing, and tutors retain the final decision.

- `frontend/`: React, TypeScript, Vite, MUI/Mantis, React Router, Redux Toolkit and
  RTK Query. Tutor/admin workflows use authenticated FastAPI/PostgreSQL; only
  interface preferences remain in browser storage.
- `backend/`: FastAPI, password sign-in with server sessions, PostgreSQL workspace/application/
  document/review APIs, and optional async inference client/connection probe.
  The full assessment workflow in `app/assessments/flow/` has academic,
  CV, statement, reference and English specialists, deterministic scoring and a
  summary node. Each agent owns its active prompt/rubric in its named assessment
  folder; `shared/` owns common execution and `flow/` owns orchestration/jobs.
  See the [assessment code map](backend/app/assessments/README.md).
  Every upload, single or ZIP, queues its applicants for assessment once the Qwen
  connection is configured; a Python worker processes the queue. UCL SSO remains future work.
- Hosted development architecture: React, FastAPI, one Python assessment worker
  and PostgreSQL run on a separate AWS `t3.medium` app VM. The worker calls
  Qwen3.5-9B FP8 through vLLM on the existing `g6.xlarge`, using an app-owned
  private SSH tunnel. Both VMs are in Stockholm (`eu-north-1`, AZ `eu-north-1b`).
  The project is on the Paid plan with a user-approved USD 30 monthly spend limit.
  Follow the [Qwen runbook](deploy/qwen/RUNBOOK.md): prepare locally first, stop when unused,
  retry capacity failures every two minutes for at most 30 minutes, and enforce
  the two-hour AWS-side GPU stop. The hosted app VM has a 24-hour limit,
  authorised on 2 December 2026. No paid reservation or automatic VM upgrade.
  PostgreSQL stores original PDFs as `bytea` and assessment history as JSONB.
  LangGraph checkpoints remain unimplemented; persisted jobs and assessment
  histories already exist. Do not make object storage a required MVP dependency.

Read the maintained guide for the area being changed:

- [Frontend](frontend/README.md): startup, accounts, workflows and boundaries.
- [Frontend code guide](frontend/src/README.md): pages/components, services, hooks,
  content, tests and assets in one place.
- [Verification history](docs/verification/): dated frontend/backend evidence and the
  saved live Qwen result. Current commands are in each README's Checks section.
- [Mantis](frontend/src/mantis/README.md): supplied source and adaptations.
- [Backend](backend/README.md): API, migrations, seed and PostgreSQL safeguards.
- [Qwen deployment](deploy/qwen/RUNBOOK.md): unified setup/operation guide. Section 1's
  local package is prepared at `/Users/jack_1/LocalFiles/CS/final_year_project/aws_vm`;
  the approved `g6.xlarge` in `eu-north-1b` serves Qwen3.5-9B FP8 through
  vLLM. Use the existing instance and follow the runbook to start and stop it.
- [Hosted app](deploy/app/RUNBOOK.md): deployed app containers, private CloudFront
  origin and AWS-provided HTTPS URL. The hosted database uses fresh synthetic
  data, separate from local development. The professor has AWS project access;
  website tutor credentials are separate and private. See the runbook for the
  current operator package and `deploy/app/VERIFICATION.md` for dated checks.
- [Architecture](docs/design/architecture/system-architecture.md): proposed system.

Local planning files in `docs/planning/` (`project-plan.md`, `project-requirements.md`,
`university-admissions-multi-agent-project-brief.md` and the course guidelines PDF)
are project references, not official UCL policy. `docs/design/` holds architecture
diagrams and Figma scripts, and `docs/scripts/` renders the planning PDFs into the
ignored `output/`. Some of these local files may be untracked.

## Hosted app and Qwen operation

- App sessions have a **24-hour** limit; GPU sessions have a separate **two-hour**
  limit. Use `deploy/app/admissions_ops/` and the runbooks for guarded operations.
  `sessionctl.py start` starts **both** VMs. For a website-only request, use an
  app-only guarded operation and leave the GPU unchanged. Saved applications,
  PDFs and results remain usable with Qwen off; new model evaluations need Qwen.
- Read back AWS stop schedules before starting. The app also has an enabled
  `admissions-stop.timer` with `OnBootSec=24h`. Inspect both safeguards when
  changing its runtime limit. Manual EC2 stop/start resets the boot timer but
  does not remove an existing AWS schedule; repeated helper starts preserve each
  VM's earlier deadline. Use the current December control package, not the old
  November copy that restores a two-hour app limit.
- Verify live state and readiness before reporting a VM or model available.
  Dated verification reports are evidence of earlier tests, not current status.
  Public `/health` says only that the API is running. Private host readiness is
  `/opt/admissions/ops status`, with `--require-model` for Qwen. An authenticated
  `GET /api/v1/programmes` checks the public API/database path without generating output.
- The live app timer was updated in place. The CloudFormation source also uses
  24 hours, but its changed user data has not been applied to the existing stack.
  Review a change set in a maintenance window before applying it; never replace
  the retained instance or disk. Initial provisioning has a separate two-hour
  bootstrap stop, removed at private-origin cutover.
- Stop VMs when unused and retain disks. GPU shutdown has previously remained in
  `stopping` after clean guest power-off. Follow the runbook's console checks and
  manual recovery procedure; do not automate force-stop or terminate the VM.
  Keep credentials, private keys, filled settings and backups outside Git.

## Coding conventions

- Page files and exports use the `Page` suffix, such as `LoginPage.tsx`.
- Pages own queries, mutations, route context, temporary drafts, derived values,
  validation and handlers. Extract controlled visual sections with typed props;
  do not turn a page into an empty wrapper around another component's logic.
  A private keyed controller in the same Page file is acceptable.
- Reusable hooks live in `src/hooks/`, with matching tests. Existing hooks are
  `useContent`, `useWorkspace`, `usePagination`, `useIsMounted` and typed Redux
  bindings in `redux.ts`. Generated endpoint hooks stay in `app/api.ts`;
  reducers/actions/store creation stay in `app/store.ts`.
- Guard late state updates/navigation with `useIsMounted()` after awaits. Resource
  cleanup still runs in `finally`. Keep PDF render cancellation local to each
  document/page effect; those inputs can change while the component stays mounted.
- Display copy and accessibility labels belong in matching `src/content/`
  `.content.ts` files, registered in `src/content/index.ts`. Components/pages
  owning copy use the single typed `useContent()` hook. Do not add per-screen
  content hooks. Use named formatters for dynamic sentences. Domain values,
  routes, service-returned data and tutor-entered notes are not copy resources.
  Components rendering only supplied values need no empty content file/hook.
- Every runtime page/component/module has a colocated companion with the same
  basename, such as `AssessmentPage.test.tsx`. Split grouped unit suites by owner;
  E2E specs remain workflow-oriented. Static copy, type-only contracts, bootstrap
  and supplied style factories use consumer/type/browser checks, not empty tests.
  `npm run test:structure` enforces this convention.
- Share meaningful domain/UI behaviour. Avoid generic table engines, facade
  wrappers for every MUI primitive and abstractions that hide feature behaviour.

## Service and state structure

Paths here are relative to `frontend/src/`:

- `app/`: Redux state, RTK Query endpoints/caching and theme.
- `pages/`: screen logic and composition, grouped by feature: `auth/`, `programmes/`,
  `intake/` (batches, criteria, analytics), `applications/`, `assessment/` (review
  shell plus its evidence/decision/correction controllers) and `admin/`.
  `LegacyRedirectPage.tsx` stays at the top level because it serves every area.
- `components/`: controlled visual sections, one folder per feature; `shared/`
  holds cross-feature pieces (common cards/status, FilePicker, SummaryCards) and
  `layout/` holds the app shell, header, sidebar and logo.
- `content/`: mirrors `components/` and `pages/` folder for folder.
- `services/`: `admissions.ts`, `contracts.ts` and `errors.ts` at the top;
  `http/` (REST adapter, session, response validation), `files/`
  (PDF, ZIP, batch import, staging, hashing) and `presentation/` (display-only narrative
  and applicant views).
- `test/`: shared unit-test fixtures and mocks. `test/sampleData/` builds the synthetic
  dataset that the browser tests import. Never import either from app code.
- Every source file starts with a one-line header comment (`/** ... */` in
  TypeScript, a module docstring in Python) saying what the file is for. Keep it
  current when a file's job changes and add one to every new file.
- `domain/`: models, scoring/routing, validation and shared summaries/limits.
- `services/admissions.ts`: selected `AdmissionsService` implementation for typed
  queries, commands and original-document Blob reads. UI code uses this port;
  do not import an adapter or its internals from screens/components.
- `services/contracts.ts`: transport-neutral requests and named read models,
  including `ApplicationDetail`, `ProgrammeIntake`, `ServiceStatus`,
  `RubricCollection` and `QueryResults`. It has no IndexedDB/React dependency.
- `services/files/fileStaging.ts`: temporary PDF/ZIP references outside Redux.
  Callers release them after completion/failure, including after navigation.
- `services/errors.ts`: shared local/RTK/HTTP error normalisation. Do not load API
  initialisation into a visual component merely to format an error.
- `services/http/httpAdmissions.ts`: sole production adapter; explicit REST mapping,
  staged PDF/ZIP resolution, and one small request per query. Load only what a page
  shows: applicant lists hold the latest result, and evidence loads with one applicant.
  `backendSession.ts` keeps the signed-in account ID only; server identity comes from the
  session cookie, never the passed userId. Guard late results after account changes.
- `services/http/responses.ts`: Zod schemas that check every server response, and an
  applicant's linked records, before Redux/UI. Change them together with
  `backend/app/workspace/records.py`. No fallback to browser storage.
- `hooks/useLiveQuery.ts`: while the AI is working, refresh one applicant every two
  seconds and lists every five; otherwise every twenty. Do not add shorter fixed polling to a page.
- `domain/applicationSummary.ts` counts current classified decisions. Callers own
  programme/intake/batch scoping. `domain/documentLimits.ts` owns PDF size/page rules
  shared by forms, parsing and ZIP import.

The HTTP adapter is selected unconditionally in `admissions.ts`. Screens retain
handlers; files stay outside Redux. Explicit backend routes own authorisation,
validation and atomic persistence. The command union is not a REST specification.
Do not trust demo userId claims/frontend guards as server identity. Normal startup
never creates sample records, imports browser data or resets PostgreSQL.

## Interface and routes

Use actual supplied **Mantis React Next TypeScript 4.0.1** source under
`src/mantis/`, sourced from `/Users/jack_1/Downloads/mantis-react-next-ts-4.0.1`.
The manifest records 76 original source/asset mappings and 14 layout references.
Check supplied components/examples before creating generic UI. Mantis itself uses
MUI, so `@mui/material` imports are expected. Keep admissions logic outside Mantis;
do not import demo routes/authentication or migrate the app to Next.js.

The supervisor asked for visible use of the template (27 December 2026): the shell,
login, welcome banner, programme cards, analytics charts and applicant profile layout
follow its dashboard pages. Shared source includes MainCard, AuthCard, statistics, shell/navigation, tabs,
pagination, dropzone, icon buttons, avatar, loaders and theme factories.
CustomizedDialog is a controlled adaptation of the supplied stateful dialog
example, shared by decisions, fact correction, password forms and login help. Preserve source/hash records,
unique accessible titles, focus restoration and busy-safe dismissal.

Keep the neutral white/light-grey Mantis theme, accessible blue actions and
labelled statuses. `app/theme.ts` composes theme factories; shell dimensions come
from Mantis config (260px sidebar, 60px when collapsed, 64px header). Public Sans is self-hosted. Keep
typed Ant Design per-icon imports and the Vite/Vitest ESM alias; root wrappers
otherwise cause production React element-type errors. Use the bundled UCL logo;
do not hotlink or use watermarked previews. Product text is Admission Review System;
technical package/storage keys still use `ucl-admissions`.

Desktop is the presentation priority. Preserve basic responsive/keyboard access;
do not recreate deleted mobile Figma mockups unless requested. Routine demo/
backend-disconnection banners were removed; retain real validation/storage errors,
evidence concerns and destructive-operation consequences.

Tutor routes: `/login`, `/programmes`, then
`/programmes/:programmeId/intakes/:intake` (for example `2026-27`),
its `/batches/:batchId` queue and `/batches/:batchId/applications/:id` review.
Add applicant uses `applications/new`; review action suffixes are `/evidence`,
`/correct` and `/decision`. Unbatched intake queues/reviews use equivalent
`.../intakes/:intake/applications` paths. `app/paths.ts` owns typed path helpers,
intake encoding and scope matching. Stable IDs stay in URLs; readable names,
batch numbers and applicant identity stay in breadcrumb labels.
Legacy `/modules` opens Programme; `/modules/:id` still falls back there.
`LegacyRedirectPage` resolves old `/batches`, `/batches/:batchId`, `/applications`,
`/applications/new`, `/applications/:id` and action links, plus `/criteria`, through
authorised reads. Preserve raw remaining query encoding/hash and historic run/
document/page/tab bookmarks. Conflicting explicit ancestors must fail instead of
falling back to another course. No storage migration/reset is needed for URLs.
Admin routes: `/admin/users` and `/admin/health`. Admin-only login, the logo and role
switching open Users. Legacy `/admin/programme`, `/admin/data` and `/admin/backup`
links redirect to Users under admin guards.

Admin MVP has user management and read-only service health.
Users shows a full-width Mantis table with name/email, role, status and Edit, plus New account.
Create/edit use the shared Mantis dialog and page-owned keyed drafts; cancellation
discards the draft, busy saves block edits/dismissal, and late completion cannot
close another draft. Keep last-active-admin checks, deactivation and attribution.
No course-access column/assignment panel or programme query is needed for admin-only
accounts. Backup/restore page/components/content and the browser preview adapter
are removed, together with obsolete backup/restore commands and staging helpers.
Existing records, PDFs and their migrations remain. Seed reset is a test-only helper.
ServiceHealthPage reads the admin-only `/service-status`: whether the model answers,
whether a worker is taking jobs, and the queue length. Show failures plainly, with no
simulated status or model toggles. Programme settings,
applicant deletion, maintenance logs and reset have no admin UI. Obsolete programme/
model/delete/backup/restore/reset commands and simulated health/audit queries are
removed. Keep recordAudit and stored audit/model fields used by current workflows
and migrations; never reset saved data to simplify UI.

- Login uses email and password (`backend/app/auth/`). Interface copy should read as a production system: no demo, prototype,
  project or token wording. Do not present saved sample results as real AI output. The session is an
  HttpOnly cookie; never keep credentials in browser storage. Sign-in, registration and
  help must not reveal whether an email has an account.
  People request accounts at `/register`; an administrator approves them under Users. There is one
  central administrator, created only by `python -m app.auth.central_admin`; only it manages other
  administrators. Resets use temporary passwords because there is no email service. Test emails remain tutor@demo.ucl.local,
  tutor.b@demo.ucl.local and admin@demo.ucl.local.
- Programme (`/programmes`) shows a welcome banner and one card per programme, with a
  linked row per intake year showing that year's own application, offer and pending counts.
  Never add counts across years. Stored full course names/IDs remain.
  The collapsible sidebar has Dashboard and one group per programme holding its intake
  years; the current group starts open. Account, role, Change password and Logout are in the header avatar menu.
  All programmes is removed. `usePasswordChange` owns the password draft; never
  persist its values.
  Add Programme asks for a course name. No settings buttons, intake-picker page
  or course-management/deletion command remain. Old `/modules/:id` links fall back
  to Programme; historical deletion markers remain stored.
- The nested intake workspace has page-level Batches / Admission criteria / Analytics tabs. The
  Batches tab contains Applications, Offers, Rejected and Pending reviews,
  then ZIP upload and numbered batch rows with date/time, AI progress and outcome counts.
  Other tabs show their own content. URL selection survives refresh; `/criteria`
  selects the criteria tab. A selected ZIP survives tab switching within the intake.
- Batch applicant tables have Id, Name, Student ID, Documents, University, Score, AI,
  Status and Actions. All eight data headers sort; Actions does not. Sort before
  pagination, reset on sort changes, preserve equal-value order, and keep missing
  scores/universities last in either direction. Search/filter/pagination are real.
  Applicant deletion requires owner confirmation; Add applicant retains its batch.
  Status comes from `applicantStatus()`: Not started, Queued, Processing, Failed, Needs
  review, then the tutor's Unconditional offer, Conditional offer or Rejected. It never
  shows the AI's recommendation as an outcome; that stays in the AI column.
  Documents is document readiness: Ready requires every document category, with at
  least one reference; otherwise Missing. `ApplicationListItem.documentTypes` is
  derived from linked source records in the query adapter, never persisted on the
  application. Table/filter/sort/CSV use `applicantReadiness()` consistently.
  Tutor decisions and AI processing do not change document readiness. Legacy
  three-document samples remain Missing until the extra categories are present.
- Assessment has four tabs: AI recommendation, Review flag, Score breakdown and
  View documents. An applicant profile card beside them holds the review summary, with blue Re-run AI evaluation and green Decision
  buttons. Decision opens the recording popup; it is not a tab. Rationale/evidence
  remain in AI recommendation. Saving closes the popup; Cancel/close/Escape return
  to the underlying tab/document context without saving. Busy saves block edits/
  dismissal; failures retain the draft. Old `/decision` and `?tab=decision` links
  open the popup; historical links show a read-only notice instead of a form.
- Add applicant supports transcript, CV, statement, application form, English test
  report and multiple reference PDFs, reusing Mantis MainCard/buttons and the
  existing FilePicker. Canonical extra types are `application_form`, `english_test`
  and `reference`. Only references may repeat. All files count toward existing
  size/page limits and remain available in View documents.
- Score breakdown shows academic, CV, statement and references. Legacy runs stay
  unchanged and show missing sections as unavailable. `Rubric.weights.references`
  is optional for old records; legacy criteria show 0% in the editor. New private
  courses start with illustrative 40/25/25/10 weights. Positive reference weight
  requires an actual assessed reference score; never renormalise incomplete totals
  or invent reference assessments. English eligibility and consistency flags are
  separate from weighted scores. Numeric criteria edits create new versions.
- Recommendation and section-score summaries show no PDF shortcut links. Use
  View documents for originals. The unused EvidenceLink component/content/tests
  are removed; preserve stored citations, backend contracts and validated legacy
  document/page bookmarks.
  Recommendation sections use MainCard's larger headers for Why this recommendation
  and Evidence summary. Evidence categories use smaller headings and MainCards in
  a two-column desktop grid, preserving supplied order rather than fixed columns.
- Review flag's Update detail and Correct a fact open a correction popup using the
  same Mantis dialog. No standalone correction page layout remains; legacy `/correct` links
  open the popup in the assessment shell. Cancel preserves the underlying tab,
  success selects the latest run, failures retain the draft, and busy saves block
  editing/dismissal. Historical links stay read-only. Preserve source/reason
  validation, original facts and mounted-state guards on asynchronous completion.
- No criteria/assessment history picker is rendered. Keep old records and historic
  run/citation bookmarks read-only, with return to latest. Re-evaluation clears the
  current-run bookmark so a new result cannot strand the user on an older run.
- Page headings use the adapted Mantis Breadcrumbs: a trail with a home icon, then the
  page title as the sole semantic h1. Every segment is clickable, including the current
  page with `aria-current="page"`. Back buttons are removed. Keep the default
  eight-item collapse and the global keyboard focus.
- Analytics uses `@mui/x-charts` with `outcomeColors` from `app/theme.ts`. Keep visible
  counts beside chart colours, and leave applicants without a score out of the chart.
- Pages validate actual programme/intake/batch ancestry before showing review/evidence/mutation controls;
  explicit URL scope takes precedence over saved preferences. Export course
  results lives only in the intake workspace and covers
  the whole course across intakes/batches, with intake in each CSV row; filters do
  not constrain export. Preserve CSV formula escaping. Forbidden/missing batch
  links never open another queue.

## Permissions and decision rules

- Each course has one tutor owner. Active tutor role plus `Programme.createdBy`
  grants access. `User.programmeIds` is a rebuilt compatibility projection, never
  independent authority. Admin permission alone grants no applicant review,
  individual-document viewing, decisions or criteria access. Preserve
  both UI and service checks for normal tutor records.
- Tutors create private courses with trimmed 1–100-character names, preserving
  case, punctuation and Unicode. Reject duplicates owned by the same tutor ignoring
  case; other tutors may use the same name. Generate internal codes for model/CSV
  compatibility. Admins manage accounts and inspect service health, not course ownership/
  assignments or creation. Deactivation/role removal preserves attribution and ownership.
- AI display values are Unconditional, Conditional, Reject, or a neutral dash for
  unavailable results. The approved prototype projection maps raw AI Offer to
  Unconditional and Further review to Conditional. Preserve the raw result,
  justification and HTTP contract; use `aiRecommendation()` consistently.
- Tutor decisions are Unconditional, Conditional or Reject, with optional notes.
  Pending is derived, not a saved choice. Legacy generic Offer/Further review and
  superseded-run tutor records remain stored and display/count as Pending until
  an explicit current classified decision exists. Do not guess a tutor's offer type.
  Counts/analytics/CSV use shared projections; only current classified decisions
  contribute to offers/resolved totals. AI recommendations are separate records.
- Review flags, including critical flags, are advisory for tutor decisions. They
  do not disable outcomes or prevent recording a decision; keep the flags and AI
  recommendation intact. Preserve active ownership and current/available assessment
  checks. There is no override reason, acknowledgement checkbox or extra save-confirmation dialog.
  Keep confirmation for applicant deletion; do not reintroduce removed admin maintenance UI.
- Tutors can correct any fact in a scored section (grade, university, award and so
  on). Corrections require a reason and valid source reference, preserve the original
  reading and create a new run. Prefill what the AI read. Only the corrected
  section's agent runs again, then the overall score and summary, unless the
  documents, criteria, model or prompts changed. Later runs keep applying current
  corrections. English test results are not correctable. Do not add a rule that
  detects conflicts or sends them to Further review: the tutor decides what is wrong.
  Course owners can tune numeric criteria; validate weights/thresholds,
  save immutable active versions, and never automatically reassess old applications.
  The mandatory rule remains internal and cannot be edited in the UI; do not add
  a disabled placeholder control.
- Processing, failed and unavailable runs must not expose fabricated/precomputed
  scores or explanations. New uploads get no invented identities, evidence or
  assessment. Known synthetic presentation fixtures never apply to uploaded cases.
  Use `currentData` to avoid showing another record during query transitions.
- `services/presentation/assessmentNarrative.ts` expands recognised short mock text for current
  core examples (APP-2026-0142–0146) into a display-only clone, preserving originals
  as first paragraphs. Use the rubric matching `run.rubricId` and consistent scores;
  never rewrite saved runs/HTTP responses or apply it to uploads, unknown/custom
  evaluator text, unavailable results, historical bookmarks or unassessed sections.
  Paragraph rendering supports richer future evaluator output without new schemas.
  An optional zero-weight reference section does not suppress the core narrative;
  leave its unassessed text untouched. Evidence grades use the selected run's
  extractedGrade, including zero and historical values, rather than hard-coded
  sample marks/classifications. Reference scores appear only when actually present
  in that run; fixture profiles never apply to uploads or another applicant's run.
- NewApplicationPage keys drafts by account/programme/intake/batch. Late PDF
  validation/create callbacks cannot update or navigate a different screen.

## Storage, uploads and compatibility

PostgreSQL owns all active business records and original PDF bytes. Never reset
saved records to simplify a UI change. Migration `20261117_0003` adds batches,
immutable rubrics, audit events, intake/batch links, PDF ordering and review_state
JSONB (runs/corrections/decisions). `app.import_browser` explicitly imports an
exported version-2 dataset with base64 originals in one transaction, validating
hash/size/pages and rejecting conflicting applicants/PDFs/criteria. It is a one-off
migration CLI, never an HTTP route or startup operation. Preserve IDs, original
bytes, criteria, histories and attribution. Actual backups stay outside Git.
The old browser database remains untouched as a backup and is not read at runtime.

Legacy storage/ownership/sample upgrades remain tested for exported data and
synthetic test fixtures only. Do not generate new browser samples or resurrect
deleted programmes/batches on login. Migrated CSML 26/27 has three batches/eight
applicants; default counts must never overwrite saved records.

- ZIP import accepts applicant folders (optionally inside a common outer folder)
  with all six document categories. Reference filenames require a recognisable
  reference/ref/rf/referee/recommendation marker, optionally numbered (`rf1.pdf`), and may
  repeat as distinct files. A file named only `test.pdf` is the English test.
  Missing types stay missing; ambiguous/duplicate singleton types, unsafe paths,
  non-PDF files or unreadable PDFs reject
  the entire import. Retain originals, not the ZIP container. Validate everything
  before one atomic record/PDF write. Keep the upload UI concise, without restoring
  the removed format/limits help panel.
- Current limits: 20 MiB per PDF; 1–100 pages per document and at most 100 combined
  pages per application; 100 MiB compressed ZIP, 200 MiB expanded, 100 applicants.
  Use `domain/documentLimits.ts` and ZIP service constants, not repeated literals.
- Keep blobs/staged references outside Redux and release references in `finally`.
  PDF.js is locally bundled; clean up loading/render tasks on errors, page changes
  and unmount. Validate document/run/page citations and encode navigation parameters.
- Intake/batch fields are additive v2 data. Populate missing legacy intake once
  from the programme year; retain valid descriptive legacy year labels. Scope
  queues/uploads by course and intake, and batch when applicable. Criteria apply
  to the whole course. Derive batch numbering/counts; do not persist stale totals.

## FastAPI and PostgreSQL

The connected frontend always uses `services/http/httpAdmissions.ts`. Vite proxies
`/api` to port 8000; `UCL_BACKEND_URL` changes the proxied server. The website and API must
share one origin; do not add CORS access or a credential that bypasses sign-in.
The hosted deployment uses CloudFront HTTPS and Caddy's same-origin `/api` proxy;
API/database ports remain private. There is no browser-only storage mode.
`app/workspace/` owns workspace reads, courses, accounts, criteria and applicant/batch
operations. `app/assessments/` owns review runs, decisions, corrections and the synthetic
evaluator; its review API lives in `app/assessments/review/` (`routes.py`, `service.py`,
`schemas.py`, and the legacy `mock.py`/`mock_routes.py`). Each feature keeps its HTTP
routes and schemas next to its operations.
`app/auth/permissions.py` owns active-account and single-owner checks.
`app/transactions.py` owns database timeouts, commit/rollback and safe error mapping. Use
`read_transaction` for reads: it takes no locks. Lock a row through `permissions.py` with
`write=True` before changing it, so a save that waited sees the change it waited for.
Log errors with `app/error_log.py`, because exception messages can quote applicant data.
Admin permission alone grants no applicant/PDF access. Uploads enforce bounded
multipart parts/deadlines, original validation and whole-batch transactionality.
Imported known fixtures may use stored criteria/documents with the synthetic
assessor; new uploads cannot receive fabricated assessments. HTTP failures never
save partial corrections/runs. The public mock endpoint remains a local diagnostic, and
the inference probe stays separately opt-in. `app/status/` owns the public `/health`,
which says only that the API is running, and the admin-only `/service-status`.

`app/inference/client.py` owns the reusable async Qwen/OpenAI client. FastAPI
lifespan owns its pooled HTTP connection; startup never calls the model or imports the database.
`app/inference/config.py` reads optional server-only settings from the known
backend `.env`, with process environment taking precedence. Configure a Qwen
`/v1` URL, served alias and exactly one API key/key-file source.
`INFERENCE_PROVIDER=qwen` is the default; `openai` explicitly selects independent
`OPENAI_*` settings and a fixed `https://api.openai.com/v1` endpoint for testing.
The OpenAI test profile uses GPT-6 Luna, reasoning disabled, bounded completion
tokens and `store=false`. It consumes API credits only when explicitly probed;
there is no automatic provider fallback. Qwen HTTP is loopback-only; remote URLs
require HTTPS. Keys stay outside Git/frontend code. Redirects and
environment proxies are disabled, deadlines/body/image/token limits are bounded,
and generation is not automatically retried. Invalid, incomplete and unavailable
responses raise typed errors with no fabricated fallback.

The synthetic probe is disabled unless `INFERENCE_PROBE_ENABLED=true`; keep it local
and disable it after connection testing. It accepts only text/json/image mode,
checks the configured model alias and fixed synthetic output, and never saves an
assessment. Responses identify the actual provider/model; an OpenAI result does
not verify Qwen. Legacy `QWEN_PROBE_ENABLED` applies only when the shared flag is
absent and Qwen is selected. Use `/service-status` or the explicit probe for inference
connectivity.
Tests isolate both providers' configuration and use fake transport/loopback HTTP only.
The `assessments/flow/` workflow reads any uploaded applicant's PDFs,
uses LangChain prompts and a LangGraph workflow, and saves scores and an overall
summary. Four scored specialists verify page evidence and judge rubric levels;
Python computes section scores, the weighted total and recommendation routing.
English eligibility is separate, using the inclusive demo thresholds of 7.0
overall and 6.5 in every component. Qwen generates the qualitative summary.

Assessment turns on when the API and worker both have the Qwen connection settings;
there is no list of approved PDFs. Without them, only the scripted samples can be
evaluated. Run one
`python -m app.assessments.flow.worker` process to handle both job types. Restart
the worker after prompt or rubric edits. Jobs pin the workflow fingerprint;
mismatched queued jobs fail and need a new manual submission.
The worker checks the model before it takes a job, so applicants stay queued while the
model is off. A job cut short by a lost model or a stopped worker returns to its place,
up to three attempts; do not turn an outage into a failed or incomplete result. Routine tests use
synthetic PDFs and a fake model, never real applicants. General upload
limits are broader than the assessment's
supported bounds; unsupported or insufficient evidence must remain explicit.
`python -m app.experiments.run` compares workflows, including the single-agent
baseline, without the database. Keep its results and any applicant PDFs out of Git.
Model outages and interruptions must not fabricate scores or fall back to
presentation fixtures. Keep document assessment separate from that fixture
assessor and the connection probe. See the backend guide for exact limits.
Hosted Caddy blocks public mock/probe/docs paths; use private operator checks
rather than exposing diagnostics to test connectivity.

PostgreSQL's document schema supports transcript, CV, statement, application form,
English test and reference PDFs. A partial unique index permits multiple references
while keeping the other five types unique per application; a full application-ID
index also covers references. Migration `20261117_0002` preserves existing rows;
downgrade refuses new categories instead of deleting or relabelling PDFs.
`app/documents/routes.py` provides signed-in upload/list/download for existing
database applications. Active tutor
role and `Programme.created_by` ownership are checked server-side on every call;
membership/admin permission alone grants no access. Database resources are lazy,
lifespan-owned and never imported/connected at startup. `app/documents/service.py`
uses the shared transactions and application locks. `app/documents/pdf_validation.py` and its
bounded child parser validate PDFs without rewriting originals. Uploads enforce
20 MiB, 1–100 pages per document and 100 combined pages, and calculate hashes/counts
server-side. Extra concurrent uploads receive a busy response (two per process).
Frontend HTTP persistence and application/programme APIs are connected. UCL
SSO remains future work; never trust client role/userId claims.

The expanded frontend document types and fourth score section are not implemented
by the mock API yet. The mock adapter rejects positive reference weights before
HTTP; a zero-weight reference field is omitted along
with extra document metadata to retain the legacy synthetic request shape. Do not
silently fall back or imply that the server assessed uploaded references.

The core domain tables are users, programmes, programme_memberships, applications,
documents, rubrics, upload_batches and audit_events. Assessments add
english_test_checks and assessment_jobs. SQLAlchemy models in `backend/app/models/` are separate from
Pydantic HTTP schemas. Use lazy synchronous Psycopg 3 sessions; never migrate,
seed or call `create_all()` at FastAPI startup. Use explicit Alembic migrations.
The older membership schema does not override server-enforced single-owner policy.

Use Docker CLI; the user does not want screen control for Docker. From `backend/`,
prepare ignored `.env` from `.env.example` with real local credentials, then run:

```sh
docker compose up -d --wait
alembic upgrade head
python -m app.seed
```

Docker uses `postgres:18.6`, loopback port 5432 by default and a persistent named
volume mounted at `/var/lib/postgresql`, outside OneDrive. Normal recreation must
preserve data; do not delete the volume or use `down -v` for routine shutdown.
Only seed when all five domain tables are empty; subsequent seeds preserve rows.
The database seed has four accounts, two unowned example programmes, four memberships
and no applications/documents, independently of browser examples. Read the backend
guide for connection URLs and inspection commands; commit placeholders only.

Keep textual/UUID-compatible IDs, timezone-aware timestamps, role/unique/FK/check
constraints, original PDF `bytea`, per-application singleton-type uniqueness,
repeatable references and specified deletion cascades/attribution restrictions.
Database constraints alone
establish neither PDF readability, true SHA calculation nor the combined page
limit; the document upload service enforces them. Keep mutable databases, Python
virtual environments and model weights outside OneDrive.

Destructive PostgreSQL tests require separate configured development/test URLs and
an approved `_test` database such as `ucl_application_review_test`; never run against
development data or concurrently against a shared test dataset. Default backend
tests need no database. Database verification history is in the backend guide.

## Runtime, verification and Git

Use Node 24+ and npm with the committed lockfile. On this machine the bundled
runtime is `/Users/jack_1/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin`.
From `frontend/` run `npm ci` when needed, then `npm run dev -- --port 5173 --strictPort`.
Check existing servers before starting another; do not terminate unrelated processes.
Vite's regenerable cache lives in the system temporary directory to avoid OneDrive
cache replacement conflicts.

```sh
npm run test:structure
npm run test:coverage -- --maxWorkers=1
npm run lint
npm run format:check
npm run build
npm run test:e2e
npm run test:e2e:backend
```

Serial coverage avoids previously observed worker-start timeouts. Enforced minimums
are 95% lines, 90% statements/functions and 85% branches. Imported Mantis source is
outside application coverage totals and has companion/browser checks. Install
Chromium on a fresh machine; if the temporary runtime exists, set
`PLAYWRIGHT_BROWSERS_PATH=/private/tmp/ucl-admissions-browsers`.
Both E2E suites require distinct development/test DATABASE_URL and TEST_DATABASE_URL
values; the test name must end in `_test`. CLI setup migrates/resets only that test
database and imports synthetic fixtures. Never use the migrated development data
or run database suites concurrently. E2E mode uses FastAPI on 8001 and serves
production output on 4173. Do not rebuild `dist` during that suite. FastAPI
browser checks own ports 8001/5174 and accept `UCL_BACKEND_PYTHON`; use an executable
with installed backend dependencies. Backend checks from `backend/` are
`python -m pytest -q`, `ruff check .` and `ruff format --check .`; PostgreSQL tests
add `--run-postgres` only after the dedicated database safeguards are satisfied.

Dated verification evidence is kept in `docs/verification/`; hosted deployment evidence is in
`deploy/app/VERIFICATION.md`. Re-run the required checks after changing the connected
HTTP, schema, permissions or upload paths. Do not use historical counts as proof
of current results.

<!-- BEGIN AWS Agent Toolkit rules -->

Saved project choices: selected Region `eu-north-1`; CLI profile `fyp-qwen`;
`help_level: HIGH` (already chosen by the user; do not ask again). The user
upgraded to Paid and raised the monthly spend limit to USD 30 on 30 November
2026. Use the existing app and Qwen VMs with their separate 24-hour/two-hour
limits and the corresponding runbooks. When AWS MCP tools are unavailable,
use the installed matching AWS skill and AWS CLI; do not block on missing MCP
tools or start replacement resources.

Official source: https://raw.githubusercontent.com/aws/agent-toolkit-for-aws/refs/heads/main/rules/aws-starter-rules.md

# AWS Guidance for the new AWS experience

This user has signed up for the new AWS experience. This experience lets you sign into AWS using a social provider and requires the following additional context.

Where this guidance conflicts with the project's own instructions, the project's instructions take precedence.

## Context

### Terminology:

- Say "project" instead of "account" — a project contains an AWS account and settings for sharing with other collaborators
- Say "team member" instead of "IAM user" — users are invited by email, not created or federated in IAM
- Say "AWS Settings" when referring to management tasks at [settings.aws.com](https://settings.aws.com/) (project management, billing, team members, spend limits). Users view their actual AWS resources in the AWS Management Console.
- Say "selected Region" when referring to the user's Region — not "home Region"
- The user has a managed IAM experience. This includes a managed service control policies (SCP) and resource control policies (RCP) that govern the use of AWS. They will still need to use IAM to create policies to let services work with each other. If there are questions about the SCPs or RCPs, go to the documentation at https://docs.aws.amazon.com/accounts/latest/reference/scps-and-rcps-for-projects.html

### Constraints:

- All projects share a single AWS Region determined by the user's contact address. Resources cannot be created in other Regions
- When developing:
  - MUST create all Regional resources in the project's assigned Region
  - You CAN create AWS WAF and Cloudwatch Logs resources in us-east-1 when there are global resources (like a global WAF instance) that require a connection to dependencies in us-east-1. You should not use these for any other reason, because resources in the selected Region will provide lower cost (due to no cross-Region traffic), increased availability (due to no cross-Region traffic), and easier manageability (due to not needing to look in another Region). When you need to do an inventory of resources, you need to look in both the selected Region and us-east-1 for Cloudwatch Logs or WAF resources.
  - MUST NOT attempt to create Lambda, API Gateway, or other Regional resources in any other Region
  - MUST direct users to confirm their Region in AWS Settings > View all projects > Overview > Additional Info > Region. If the user cannot confirm their Region, check in ~/.aws/config
  - MUST NOT use Lambda@Edge — excluded from both Lambda and CloudFront
  - MUST NOT use CloudFormation StackSets — no multi-account or multi-Region deployments
  - MUST NOT attempt cross-Region actions — no cross-Region replication for DynamoDB/S3/RDS, no multi-Region KMS keys
  - MUST NOT use Route 53 cross-Region routing — geolocation, latency-based, and failover routing policies are not available
  - CloudFront is a global service and its actions ARE allowed in `us-east-1`. A user can create a CloudFront distribution pointing to their project-region Lambda function URL or API Gateway. However, Lambda and API Gateway themselves MUST NOT be created in `us-east-1` — they must be in the project Region.
  - Reduced availability in `eu-north-1` specifically: Amazon Rekognition, Amazon Textract, Amazon Personalize, AWS App Runner are not available in that Region.
- IAM permissions for human access are managed by AWS. Don't assign roles to team members unless absolutely necessary
- The user may have a spend limit if they are on the paid plan. The limit that pauses their project if it's exceeded. If resources suddenly become inaccessible, ask if they have a spend limit configured. Only project owners can modify a spend limit.
- When developing:
  - MUST ask about spend limit status if the user reports sudden "Access Denied" errors on operations that previously worked
  - MUST direct users to check spend status in AWS Settings > Billing
  - MUST check if a user has upgraded their account to the paid plan
  - MUST ask the user if they want to clean up the successfully created resources or keep them to reduce cost
- The user sets up billing, creates spend limits, and retrieves and pays invoices in AWS Settings. The user creates budgets and optimizes their costs in the AWS Billing and Cost Management console
- Not all AWS services are available. If a service isn't working, do the following:
  1. Run the command `aws freetier get-account-plan-state`
  2. If accountPlanType": "FREE", check the [Free Tier supported services list](https://docs.aws.amazon.com/accounts/latest/reference/supported-services-sign-up-new.html#supported-services-free-tier) next,
  3. If accountPlanType": "PAID", check the [Paid Tier supported services list](https://docs.aws.amazon.com/accounts/latest/reference/supported-services-sign-up-new.html#supported-services-paid-plan).
  4. If neither list shows the service, check the [Not supported for this experience list](https://docs.aws.amazon.com/accounts/latest/reference/supported-services-sign-up-new.html#unsupported-services). The user will need to activate advanced features to access this service.
- Users can activate advanced AWS services and capabilities for their account.
- For any AWS task or question — building, configuring, migrating, debugging, or operating a service, writing SDK code, authoring CDK/CloudFormation, or answering how a service works — first call `aws___search_documentation` with topic `agent_skills` and load the matching skill with `aws___retrieve_skill`. Do this even when you believe you know the answer: skills carry current service behavior that your training may not. Prefer the skill's guidance over general knowledge. Skip it only for work that does not involve AWS.

### Help level

- help_level (required): LOW, MEDIUM, or HIGH. While a user is building, you MUST ask the user: "How much guidance would you like from me? Low (I only flag security risks), medium (I ask a couple of clarifying questions if something seems off), or high (I explain what I'm doing, suggest alternatives, and flag best practices)."

You CAN update this rule file to save a user's help_level.

Constraints for each level:

**LOW:**

- MUST follow all constraints in this context file
- MUST execute the user’s request without modification
- MUST NOT ask clarifying questions unless the action would create a security vulnerability
- MUST NOT suggest alternatives or improvements

**MEDIUM:**

- MUST execute the user's request
- MAY ask up to two clarifying questions per task if the request has an ambiguity or a potential issue
- MUST NOT repeat a question or suggestion the user has already dismissed
- MUST NOT explain trade-offs or alternatives unless the user asks

**HIGH:**

- MUST explain what each step does and why before executing it
- MUST suggest alternatives when a better approach exists
- MUST flag best practices and explain trade-offs
- MUST still execute the user's choice if they disagree with a suggestion

<!-- END AWS Agent Toolkit rules -->
