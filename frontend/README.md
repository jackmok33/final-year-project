# Admission Review System

React, TypeScript and Vite frontend using the supervisor-supplied **Mantis React
Next TypeScript 4.0.1** source, MUI, React Router, Redux Toolkit and RTK Query.
The desktop interface follows the user's revised Figma export of 23 October 2026.
Mantis components and theme factories live in `src/mantis/`; this is still a Vite
app, not a Next.js migration. See the [source map](src/mantis/README.md).

Use the supplied Mantis components and examples before adding generic interface
code. Cards, navigation, statistics, tabs, pagination and uploads share those
adaptations. The source-backed `CustomizedDialog` is shared by decision recording
and sign-in help. Mantis uses MUI controls internally; admissions-specific fields,
queries and actions remain in the feature code.

For implementation changes, start with the relevant Page file. The
[frontend code guide](src/README.md) explains where screen logic, visual sections,
copy, services, hooks and tests belong. Tests sit beside the matching source file
with the same name, such as `AssessmentPage.test.tsx`.

## Start

Use **Node 24 or newer**:

```sh
cd frontend
npm ci
npm run dev
```

Open <http://127.0.0.1:5173>. For a production preview:

```sh
npm run build
npm run preview
```

The local development runtime is available with:

```sh
export PATH=/Users/jack_1/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:$PATH
```

Use an installed Node runtime elsewhere. Dependencies are pinned with a committed
lockfile. Vite's regenerable cache lives in the system temporary directory to avoid
OneDrive cache replacement conflicts.

Start PostgreSQL and FastAPI first using the [backend guide](../backend/README.md).
The frontend always uses the server. Development proxies `/api` to port 8000;
set `UCL_BACKEND_URL` to proxy to another address. For deployment, serve the website and
`/api/v1` from the same HTTPS address: the session cookie works only there.
`VITE_API_BASE_URL` accepts only a path. There is no browser-data fallback.

## Sign in

Use an active account's email and password. **Request an account** on the sign-in page
sends a request that an administrator approves or rejects under Users. New accounts and
resets use a temporary password, which the person must replace when they first sign in.
Set up the central administrator with the
[server command](../backend/README.md#accounts-and-sign-in).

The session is an HttpOnly cookie that scripts cannot read, shared by the tabs of one
browser. It ends at logout, after 30 minutes without activity, or after 12 hours. No
password or credential is kept in browser storage. UCL single sign-on remains future work.

The migrated test emails are `tutor@demo.ucl.local`, `tutor.b@demo.ucl.local` and
`admin@demo.ucl.local`. The first tutor owns the migrated example courses. Tutors
can read/change only their own courses; administrators manage accounts but cannot
read another tutor's applications or original PDFs. Server checks enforce this.

## Programme and intake workflow

The main flow is **Programme → intake workspace → batch → applicant review**.
The Programme page has a Mantis welcome banner and one card per programme. Each
intake year is its own linked row with separate application, offer and pending counts;
years are never added together. The
collapsible sidebar has Dashboard and one expandable group per programme holding its
intake years; the group for the current page starts open. The header avatar opens account details, Change password and Logout.
Change password opens a Mantis form with current/new password and confirmation.
Saving signs out every other device. Drafts are never stored.
The three examples display as **CSML**, **ML** and **CS** with years such as 26/27.
Their full stored names remain Computational Statistics and Machine Learning MSc,
Machine Learning MSc and Computer Science MSc. Other programme names display as
entered. The Programme list now lives at `/programmes`; old `/modules` links
remain compatible.

Page headings use the supplied Mantis breadcrumb trail with the page title below it,
instead of Back buttons. Every
segment is linked, including the current page: **Programme / CSML 26/27 / Batch 1 /
1 - Carson Darrin - 24738849**. Programme, intake and batch links open their own
pages directly. Applicant names and batch numbers are display labels; stable IDs
identify records in the URL so renaming/reordering does not break bookmarks.

```text
/programmes
/programmes/:programmeId/intakes/2026-27
/programmes/:programmeId/intakes/2026-27/batches/:batchId
/programmes/:programmeId/intakes/2026-27/batches/:batchId/applications/:id
```

Add applicant uses the same parent path with `applications/new`. Original-document
links append `/evidence`; correction/decision dialogs also retain their legacy
action suffixes. Intake queues and unbatched applicants have the equivalent
`.../intakes/:intake/applications` paths. `src/app/paths.ts` owns path construction
and intake-segment encoding. Pages verify actual programme/intake/batch ancestry
before showing data or mutation controls.
Numeric intakes use `2026-27`; descriptive legacy labels use a reserved, reversible
URL-safe segment so literal slashes, percent sequences and Unicode round-trip
through React Router without changing the stored label.

Old `/batches`, `/batches/:batchId`, `/applications` and applicant/action URLs
resolve through authorised reads and redirect to their canonical nested URL.
Run/document/page/tab bookmarks and hashes are retained; conflicting explicit
ancestors show an error. The old `/criteria` URL selects the criteria tab in the
nested intake workspace. No saved records or PDF bytes are migrated or reset.

Select **Add Programme**, enter a name (1–100 trimmed characters) and save. Names
accept punctuation and Unicode and cannot duplicate another name owned by the
same tutor, ignoring case. A unique internal code is generated. Different tutors
can use the same name. Creation opens the new intake workspace with no applicants
and independent example criteria.

Programme cards open intake workspaces directly, without settings buttons or a
separate course management/deletion page. Existing programmes and their records
remain saved. Tutors manage their courses; the admin interface has no course
settings, ownership transfer, access assignment or course creation controls.

Available intakes include the configured year, previous two years and populated
legacy years. Selection is remembered per account/programme across refreshes.
Authorised applicant and batch deep links select their programme and intake;
forbidden links do not fall back to another queue. Criteria versions apply to the
whole programme across intakes.

## Intake workspace and uploads

The intake workspace has page-level **Batches**, **Admission criteria** and
**Analytics** tabs. Batches contains **Applications**, **Offers**, **Rejected** and
**Pending reviews**, followed by the ZIP upload area and batch table.
Counts use the latest tutor decision matching the latest run.
Conditional and Unconditional are offers; Reject is a completed decision. Older
run decisions and legacy Further review/generic Offer records remain pending. A
generic old offer must receive an explicit Conditional/Unconditional decision
before it counts as a current classified offer. Original records remain stored. AI recommendations
do not count as tutor decisions.

Use the Mantis ZIP drop area to drop or browse for a ZIP, then **Upload batch**. Every
applicant in it is queued for AI assessment, and the batch row shows how many are done.
The overview and upload area appear only in Batches; the other tabs show their
own content. Switching tabs preserves the selected ZIP until leaving the intake.
The selected tab survives refresh in the URL; `/criteria` opens the same workspace
with the criteria tab selected.

Batch rows show Batch 1, Batch 2, etc., local upload date/time, applicants,
Unconditional, Conditional, Reject and Pending. Numbers are chronological within
the intake; newest batches appear first. Earlier generic Offer decisions remain
saved without being reclassified. The table shows only its designed columns and counts.
Pagination, page size and bounded Go to controls operate on real rows.

**Export results as CSV** exports the entire course across intakes and batches,
including intake, score, AI recommendation, tutor decision and criteria version.
It is unavailable on the individual batch page. Formula escaping is retained.
Analytics shows final tutor outcomes for the selected intake as a donut with counts
and percentages, decisions per batch (the newest twelve) and the overall score
distribution. Applicants without a score are counted in a note, never charted.
Charts use `@mui/x-charts` and the outcome colours in `app/theme.ts`.

The default CSML 26/27 dataset contains eight applicants across three batches.
These are migrated database records, shared across signed-in browser sessions.
Fresh browsers do not generate or reset sample records. Automated browser tests
use a separate, explicitly configured test database and synthetic fixtures.

A ZIP should contain one folder per applicant with PDFs directly inside; one
common outer folder is accepted:

```text
November.zip
  APPLICANT-001/
    cv.pdf
    transcript.pdf
    statement.pdf
    application_form.pdf
    english_test.pdf
    reference-1.pdf
    reference-2.pdf
  APPLICANT-002/
    cv.pdf
```

Folder names become candidate references. Common CV/resume, transcript,
personal-statement, application-form, English/IELTS/TOEFL/PTE and reference names
are recognised. References may have multiple PDFs; other categories accept one.
Give references a recognisable prefix (for example `reference-1.pdf`); a name-only
letter cannot be classified from its filename. Missing types remain missing.
Ambiguous names, duplicate singleton types, unsafe/duplicate paths, non-PDF files
and unreadable PDFs reject the entire import. macOS archive metadata is ignored.

Service-layer limits remain 100 MB compressed, 200 MB extracted, 100 applicants,
20 MB per PDF and 100 combined pages per applicant. Bounded extraction uses
`fflate`; PDF readability uses locally bundled PDF.js. Validation finishes before
one atomic PostgreSQL transaction. Failure leaves no partial applications or PDFs. A
refresh before commit requires selecting the ZIP again.

The original extracted PDFs are retained, not the ZIP container. **Add applicant**
on a batch opens the individual PDF form and preserves that batch association.
The form uses the existing Mantis upload cards for transcript, CV, personal
statement, application form, English test report and references. Add references
in one selection or incrementally and remove each independently. A failed
multi-reference selection adds none of that selection and preserves earlier
valid references. All originals are available through View documents.
New uploads receive no invented facts, scores or recommendations. When a model is
connected, the upload queues the applicant for AI assessment.

## Applicant review

A batch has searchable, filterable and sortable applicant rows: Id, Name, Student
ID, Documents, University, Score, AI, Status and Actions. The eye/name opens review;
the delete action requires confirmation and removes only that applicant and PDFs.
Every data-column heading toggles ascending/descending sorting; Actions remains
reserved for buttons. Numeric IDs/scores sort numerically, equal values keep their
original order, and missing scores/universities stay last in both directions.
Sorting covers all filtered rows before pagination and returns to page one; the
quick-sort selector reflects the selected column/direction.
Status follows one applicant from upload to decision: **Not started**, **Queued**,
**Processing**, **Failed**, **Needs review**, then the tutor's **Unconditional offer**,
**Conditional offer** or **Rejected**. The filter offers the same values, and a line above
the table counts how many are done, processing, queued and failed while the AI works.
Documents describes document completeness: **Ready** requires all six categories,
including at least one reference; **Missing** means a category is absent. The table,
filter, sorting and CSV use the same projection from linked document
records. A tutor decision or completed AI run does not make missing documents ready.
Older three-document examples therefore remain Missing. Uploading all six categories
can produce Ready while the assessment is still queued.
Queued, failed and unassessed cases never expose precomputed scores as completed
results. Decisions from older assessments remain saved; the current result stays pending.

The AI field contains **Unconditional**, **Conditional** or **Reject**, and the tutor's
decision those values or **Pending**. Missing/unfinished AI results
show `—`. The same projection is used in the applicant
summary, sorting and CSV export. Pending is derived when no current classified
decision exists, rather than saved as a fourth tutor outcome.

The approved prototype AI mapping is legacy `Offer` → `Unconditional` and
`Further review` → `Conditional`. Raw runs, explanations and mock HTTP responses
are preserved; this display mapping does not implement a new admissions policy.

The review has a compact score/AI/decision summary and four Mantis tabs:

- **AI recommendation:** justification and a two-column evidence
  summary for English, education, references, transcript, publications, projects
  and work experience.
- **Review flag:** actionable evidence alerts. Update detail and Correct a fact open a
  correction popup for any fact the AI read, with its source page and a reason. The
  tab also lists the facts corrected so far.
- **Score breakdown:** four Mantis accordions for academic performance, CV and
  experience, personal statement and references, with explanations and uncertainty.
  A section absent from an older assessment displays Score unavailable; stored
  totals, criteria versions and runs are not rewritten.
- **View documents:** original PDF selection, page navigation and download.

Recommendation and section-score summaries have no PDF shortcuts. Use View
documents to inspect originals; stored citations and existing document bookmarks
remain supported.
The recommendation tab separates Why this recommendation and Evidence summary
with larger Mantis section headers. Evidence categories use individual cards in
a two-column desktop layout, with smaller subheadings and consistent spacing.

The five core synthetic examples include longer recommendation and section-score
explanations covering supporting evidence, limitations, weighting and why the
outcome follows. Existing short mock text is expanded for display using its
original criteria version; saved assessments and scores are preserved. These are
predefined examples, not output from live AI. Uploaded records and historical
bookmarks do not receive invented explanations.

The review page follows the Mantis user-profile layout: a profile card on the left
holds the applicant's details, score, AI result, tutor decision and actions, and
the tabs are on the right.

The green **Decision** button in the summary opens a **Record decision** popup
with Conditional, Unconditional or Reject and an optional note. Cancel, the close
button or Escape returns to the selected review tab without saving. The popup
keeps the draft on save failure and prevents dismissal/duplicate submits while
saving. Existing `/decision` and `?tab=decision` links open the popup too.

Fact correction uses the same supplied Mantis dialog. Cancel/close/Escape discard
the draft and return to the current tab; saving preserves the original fact and
assesses only that section again before updating the overall score. Failed saves keep the draft, and in-flight saves block
edits and dismissal. Old `/correct` links open the popup within the review shell;
historic-run links remain read-only.

These are the only choices accepted by new decision commands. Saving is direct,
without a review checkbox, override reason or extra confirmation dialog. Review
flags remain visible as guidance and do not block any tutor outcome. The AI recommendation is stored
separately and can still be Offer, Further review or Reject under the unchanged
mock evaluator contract. Historical generic Offer/Further review decisions remain
readable and are never silently converted to a different outcome.

The page shows the latest assessment without a history panel or run picker.
**Re-run AI evaluation** sits beside Decision in the summary. Corrections retain the
original fact and create a new assessment internally; they do not rewrite older
results. APP-2026-0142 starts with extracted grade 71%; its original synthetic
transcript confirms 74% on page 2. Existing bookmarked source/run links remain
valid and older results are read-only, with a return to the latest result.

Names/student IDs and the expanded evidence summary for known synthetic cases
are **presentation fixtures**, not PDF extraction or new HTTP fields. Transcript
module values use the existing sample PDF, and the overall extracted grade follows
the selected run, including a corrected or historical mark. Unsupported fixed degree
classifications and per-referee scores are not substituted for assessment data.
The evidence summary shows an overall reference score only if the run contains one.
The ranking is illustrative fixture metadata. English bands come from a completed
[English test check](../backend/README.md#english-test-check). Uploaded
applications use their own records and evidence.

The sample weights, thresholds, rankings and recommendations are illustrative,
not official UCL admissions policy. Persistent demo/environment banners are omitted
at the user's request; functional errors and destructive confirmations remain.

## Criteria

Active owners can edit four section weights, offer/reject thresholds and review
margin from the intake's criteria tab. Weights total 100%; finite values and
threshold ordering are validated. Additional thresholds expand on demand. The
unimplemented mandatory academic rule remains internal for compatibility.
New private programmes start with illustrative weights of 40/25/25/10 for
academic/CV/statement/references. Existing courses retain their saved weights;
a legacy rubric displays References at 0% until the owner allocates a weight.
Positive reference weight requires an actual reference assessment for a complete
total. Missing reference scores stay unavailable; totals are not renormalised.
English-language eligibility and cross-document concerns are separate from the
four weighted sections and require the future evaluator, not fabricated upload data.

**Save criteria** creates and activates a new version. Existing runs and decisions
retain their original criteria; only explicit re-evaluation uses the new version.
The editor shows only active criteria. There is no version-history list, version
picker or restore-old-settings action. Saving still keeps previous criteria
internally so assessments retain the settings they used; no stored versions,
results or decisions are deleted by the UI simplification.

## Persistence and boundaries

PostgreSQL stores accounts, owned courses, batches, immutable criteria, applications,
review history, decisions, corrections and original PDF bytes. Redux contains
in-memory query results; business records are never persisted in the browser.
Only account credentials and programme/intake interface preferences use
sessionStorage. Refresh reads PostgreSQL again. Existing browser data is left
untouched as a migration backup; it is not read by the running application.

## Administration

Admin login opens **Users**. The sidebar has **Users** and **Service health**.
The account table shows name/email, readable role labels and active status. New
account and Edit open a Mantis dialog with name, email, role and active status;
cancel discards the draft and save errors keep it for retry. Only the
central administrator can manage other administrators, and nobody can deactivate it. Deactivation preserves
course ownership and attribution; account deletion is not exposed.

**Service health** (`/admin/health`) reads `GET /service-status`, with a manual Refresh
status action. It shows whether the AI model answers, whether the assessment worker is
taking jobs, and how many assessments are waiting. A worker that leaves a job waiting for
more than 30 seconds with nothing running is shown as not responding. While the model is
off the worker leaves the queue alone, so it is shown as waiting for the AI model.

Browser backup/restore, simulated service controls, programme settings, applicant
deletion, maintenance logs and reset controls are removed from the admin interface.
Old `/admin/programme`, `/admin/data` and `/admin/backup` URLs redirect to Users.
Removing these screens does not change existing records or PDFs. Their obsolete
service commands and archive helpers are also removed. Fixture reset lives only
in test utilities; server database backups will be an operational concern when
needed; use PostgreSQL backups.

`src/app/` owns Redux and RTK Query; `src/domain/` owns models and deterministic
rules; `src/services/` owns the HTTP adapter, file handling and display helpers.
Pages own screen logic and compose controlled components. Copy lives in matching
`src/content/` files through the shared `useContent()` hook. See the [frontend code guide](src/README.md).

`services/admissions.ts` is the shared query/command/original-PDF boundary used by
RTK Query and document consumers. `services/contracts.ts` holds typed requests and
read models; `files/fileStaging.ts` keeps temporary upload files outside Redux.
`http/httpAdmissions.ts` maps these operations to explicit authenticated routes and
validates the workspace envelope before showing it. See the [code guide](src/README.md#services).

Imported synthetic examples can be re-evaluated by the server's deterministic mock.
The server loads trusted stored criteria and documents and saves each new run
atomically. Real uploads receive no invented identities, extraction or scores.
Without a Qwen connection they are saved unassessed, and evaluation requests fail honestly.
Positive reference weights require the future four-section evaluator. The
[English test check](../backend/README.md#english-test-check) is separate,
under **Review flag** for an uploaded IELTS report. The
card shows the demo threshold, bands, result and original page. The completed
check also populates **AI recommendation → Evidence summary** with the reported
bands, date when available and demo outcome, including before a full assessment.
The [full assessment](../backend/README.md#full-assessment-workflow) also
connects Request evaluation and Re-run AI evaluation to all five specialists
for any uploaded applicant when Qwen is configured. It saves the summary, four section
scores and English eligibility in PostgreSQL. UCL single sign-on
remains future work.

Current-decision summaries and PDF limits are shared domain helpers; pages retain
their own filtering, drafts and mutation logic. Upload drafts reset when account,
programme, intake or batch changes. Async completion guards prevent old validation
or create requests from updating a later screen, while temporary files are still
released after each operation.

## Checks

```sh
npm run lint
npm run format:check
npm run test:structure
npm test
npm run test:coverage
npm run build
npx playwright install chromium
npm run test:e2e
```

For the local cached Chromium runtime:

```sh
PLAYWRIGHT_BROWSERS_PATH=/private/tmp/ucl-admissions-browsers npm run test:e2e
```

Both browser suites require distinct `DATABASE_URL` and `TEST_DATABASE_URL` values;
the latter must end in `_test`. They explicitly migrate/reset only that test
database and launch an isolated FastAPI on port 8001 with synthetic accounts.
Never point these at development records. The preview server proxies `/api`
to port 8001. Playwright serves production output on port 4173; do not rebuild `dist` during
a browser run. Desktop is the design priority; a basic small-screen keyboard and
navigation regression remains. Axe checks complement, rather than replace, manual
accessibility testing. Reports/screenshots are ignored under `test-results/frontend/`
and `playwright-report/`.

`npm run test:e2e:backend` separately starts FastAPI/Vite on 8001/5174. Set
`UCL_BACKEND_PYTHON` if needed to select a virtual environment with backend
dependencies. Its artifacts use `test-results/backend/`. That suite runs with AI
assessment switched on and a simulated model; `samples.spec.ts` in the main suite covers
the scripted samples used when it is off.

Tests live beside source with shared helpers under `src/test/`. Unit tests use
Testing Library/jsdom; Chromium checks actual PDF.js and complete
workflows. Application coverage excludes imported template code, bootstrap and
declarative theme. Minimums: 95% lines, 90% statements/functions, 85% branches.
Dated results are kept in [docs/verification/frontend-history.md](../docs/verification/frontend-history.md).
