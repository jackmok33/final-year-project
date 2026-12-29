# Frontend code guide

Where things live in `frontend/src/` and the rules for each area. Every source
file also starts with a one-line header comment describing its job.

## Pages and components

Pages use RTK Query and the `services/admissions.ts` port for application data and
original documents. Temporary file references come from `services/files/fileStaging.ts`;
error text is normalised in `services/errors.ts`. Components do not import demo
storage, dataset recovery or API initialisation for formatting an error.

Start in `src/pages/`. Pages own screen queries, mutations, temporary form state,
derived values, validation and handlers. File/component names have the `Page`
suffix. A keyed private controller may reset a draft when the selected record,
intake or active criteria version changes. Do not move all logic into a visual
component and leave an empty page wrapper.

```text
pages/
  auth/          LoginPage
  programmes/    ModulesPage (programme/intake cards)
  intake/        UploadBatchesPage (batches, criteria, analytics tabs), CriteriaPage
  applications/  ApplicationsPage (applicant queue), NewApplicationPage
  assessment/    AssessmentPage plus its EvidencePage, DecisionPage, CorrectionPage controllers
  admin/         UsersAccessPage, ServiceHealthPage
  LegacyRedirectPage.tsx  old URL redirects for every area
components/
  shared/        common building blocks, FilePicker, SummaryCards, download/time helpers
  layout/        Layout (app shell), WorkspaceHeader, WorkspaceNavigation, UclLogo
  admin/ applications/ assessment/ auth/ batches/ criteria/ evidence/ workspace/
```

`src/components/` contains controlled visual sections with typed values/callbacks.
Reusable UI mechanics such as PDF rendering, cancellation and cleanup can stay
in components. Copy belongs in matching `src/content/` files, selected through the
same typed `useContent()` hook; dynamic messages use named formatters.

Each page/component has a matching colocated test, for example
`pages/assessment/AssessmentPage.test.tsx` and `components/assessment/DecisionForm.test.tsx`.
Keep screen orchestration checks in page tests and controlled UI behaviour in
component tests. See [Tests](#tests) for the enforced convention.

`shared/common.tsx`'s `Page` renders the supplied Mantis `Breadcrumbs` adaptation when given
typed links. All segments are clickable; the current segment is the sole page
heading and has `aria-current="page"`. Pages own readable labels and authorised
parent scope. `app/paths.ts` constructs stable nested URLs; do not concatenate
display names or batch ordinals into paths. Back buttons have been removed.
`LegacyRedirectPage` resolves earlier URLs without changing stored data, retaining
run/document/page/tab query values and hashes. Layout/sidebar selection follows
validated route ancestry rather than overriding an explicit URL with preferences.

Shared workspace selection, typed Redux bindings and table pagination belong in
`src/hooks/`. Both table pages use `usePagination`; each page still owns filtering,
sorting and its queries. See [Hooks](#hooks) before creating
another shared state helper.

| Area            | Responsibilities                                                                 |
| --------------- | -------------------------------------------------------------------------------- |
| `auth/`         | Sign-in, account request and password forms, help dialog and UCL branding        |
| `layout/`       | Controlled Mantis header/account menu and programme/admin navigation             |
| `workspace/`    | Programme/intake cards and name-entry dialog                                     |
| `batches/`      | ZIP drop area, numbered batch table and outcome analytics                        |
| `applications/` | Search/filter/sort toolbar, applicant table and PDF submission form              |
| `assessment/`   | Summary, evidence groups, flags, score accordions, correction and decision forms |
| `evidence/`     | Original PDF navigation and rendering, including legacy source bookmarks         |
| `criteria/`     | Controlled active criteria fields and save actions                               |
| `admin/`        | Account requests, account table and form, temporary password dialog              |

`ModulesPage` queries owned programmes and available intakes and controls creation.
`ModuleCards` renders only direct intake links. The obsolete management page, its
settings shortcuts, deletion dialog, content and RTK deletion-preview query have
been removed. Old management URLs return to the Programme list through the route
fallback; no stored courses are deleted.
`Layout` owns workspace queries, deep-link selection, drawer/account-menu state
and sign-out handlers. `layout/WorkspaceHeader` and `WorkspaceNavigation` render
the controlled Mantis shell. `auth/ProtectedRoute` owns route permission/session
checks separately from the layout. Authorised deep links update programme/intake
selection; the visual sections do not fetch or mutate application data.
The avatar menu offers Change password and Logout without an All programmes
shortcut. `hooks/usePasswordChange` owns the password draft, validation and save for both
`Layout` and `SetPasswordPage`; `auth/ChangePasswordForm` renders controlled fields.
`hooks/useIdleSignOut` ends the session after 30 minutes without activity in any tab.

Administration has Users and Service health. `UsersAccessPage` owns account
queries and success feedback; a keyed editor owns each create/edit draft and uses
the existing Mantis CustomizedDialog. `AccountsTable` and `UserForm` are controlled,
without course queries/props or the removed UserPermissions panel. Busy saves
disable edits/dismissal, cancelled drafts reset, and mounted guards prevent late
saves from closing a replacement draft. Ownership and last-admin checks remain in
the service. `ServiceHealthPage` reads the
real HTTP probe through RTK Query and composes a Mantis MainCard with status and
reported service details; refresh/loading/error state stays in the page. Programme/
old data pages, deletion/reset controls and simulated maintenance components were
removed with their tests/content. Backup/restore UI and its browser preview adapter
are also removed. Legacy programme/data/backup routes redirect to Users under the
existing permission guards; stored records and PDFs remain unchanged.

`UploadBatchesPage` owns the selected URL tab, upload draft, archive staging,
queries, pagination and whole-course CSV export. Its private controller is keyed
by programme/intake. It composes the metrics, `ZipUploadPanel`, `BatchList`,
`CriteriaPage` and `CourseAnalytics` (decision donut, batch chart and score chart) under page-level Mantis tabs. The metrics,
upload panel and batch list live inside Batches; criteria and analytics show only
their respective content. The page retains the selected ZIP across tab switches.
`BatchList` owns the visual loading/error/empty
states and Mantis pagination controls; its values and callbacks come from the page.
Criteria is also available via `/criteria`,
which selects this workspace's criteria tab. Passing the explicit programme ID
to the criteria editor prevents a preceding selection from appearing during a
route transition.

`ApplicationsPage` owns scoped filtering/sorting/pagination and confirmed applicant
deletion. The table has nine design columns and labelled view/delete actions. The page owns
typed column/direction sort state and compares displayed data across all eight data
columns. The controlled table renders Mantis-styled sort toggles and aria-sort;
Actions stays unsorted. Quick-sort choices stay synchronised with header sorting.
Status/score/decision helpers prevent incomplete assessments and old decisions
from appearing current. `NewApplicationPage` validates PDF drafts and the optional
batch context before staging files. Its private editor is keyed by account,
programme, intake and batch, so switching context starts a fresh draft. Creation
requires an active tutor who owns the course; compatibility assignment arrays do
not grant access. Late PDF inspection/create results cannot update or redirect a
different screen. Import parsing and atomic persistence stay in services.
The individual form reuses `DocumentUpload`/Mantis MainCard for six document
categories. Selection is page-owned; reference files append as a group only after
all files pass PDF validation, and each has its own removal action. FilePicker
retains single-file callers and supports multi-file reference selection.

AI fields use `aiRecommendation()` for Unconditional/Conditional/Reject, or `—`
while unavailable. It projects legacy Offer/Further review to Unconditional/
Conditional for the prototype without changing source runs. `decisionOutcome()`
provides the three tutor outcomes plus Pending; unclassified legacy decisions and
old-run decisions remain pending. Table sorting, summaries, intake counts/analytics
and CSV exports use these same current values. Pending is not a saved radio option.

`domain/applicationSummary.ts` provides current-decision counts for applicant
queues, intake metrics, analytics and batch rows; each caller supplies its own
scope. `domain/documentLimits.ts` shares PDF size/page validation between forms,
PDF parsing and ZIP import. Stateful async completion guards
belong in `hooks/useIsMounted.ts`; resource cleanup still runs after navigation.

`AssessmentPage` owns queries, tab navigation, URL-backed correction/decision-popup state and
re-evaluation. It
shows the latest run by default without history controls; existing run/citation
bookmarks remain supported as read-only views. It composes the summary and four
tabs: recommendation/evidence, flags, scores and original documents. The summary
accepts controlled action buttons for Re-run AI evaluation and Decision. Evidence
URLs enter the documents tab; legacy decision/correction URLs open their popups. `EvidencePage`,
`CorrectionPage` and `DecisionPage` retain their own screen logic while rendering within that
shell. Current query data avoids showing
the previous applicant's PDF or form. Historic runs disable mutation actions.

`RecommendationSummary` renders only score, AI and tutor decision. `RecommendationPanel`
renders the explanation and supplied evidence groups. `EvidenceSummary`
renders supplied evidence groups without extraction. Why this recommendation and
Evidence summary use Mantis MainCard's prominent section headers; evidence groups
use smaller headings inside a two-column grid of MainCards, following supplied
group order instead of separate fixed academic/project columns. `ReviewFlags` renders Mantis
alerts and the correction actions; `TutorCorrections` lists the facts corrected so far. `SectionAssessments` renders section
accordions with scores, explanations and uncertainty. Score breakdown has four
sections including References; an absent section renders an unavailable
placeholder without mutating the saved assessment. Neither section renders PDF
shortcuts; original files are accessed through View documents. The unused
`EvidenceLink` component, its content and tests were removed. Stored citations and
validated legacy document bookmarks remain supported by EvidencePage.

For recognised short mock text, AssessmentPage supplies a display-only run from
`services/presentation/assessmentNarrative.ts` using the run's own criteria version. Summary
scores, flags, decisions and original-document logic continue using the raw run.
RecommendationPanel and SectionAssessments preserve paragraph breaks in supplied
text, including future detailed evaluator output. No saved assessment is rewritten.

`DecisionPage` owns the decision query/mutation, keyed draft and optional note.
The supplied-source `mantis/components/CustomizedDialog` renders the decision,
correction, password and login-help popups; callers supply labels and state. The former separate
`DecisionDialog` wrapper and its content were removed. `DecisionForm` and
`OutcomeOptions` are controlled, using Mantis card/radio patterns. Successful save
closes the popup and updates the summary; Cancel/close/Escape preserve the review
tab without saving. Saving disables edits and dismissal; errors retain the draft.
Historical deep links show a read-only notice instead of the form. An unmounted
popup cannot navigate after an in-flight save completes.
No override reason, acknowledgement checkbox or extra save dialog exists. The
service still enforces active ownership, current/available assessment and allowed
outcome rules. Review flags remain visible as guidance and do not block tutor decisions.
Original recommendations and legacy decisions remain separate stored records.

`CorrectionPage` now renders only within the review dialog, with no standalone
page layout. Its keyed draft starts from a fact the AI read in the chosen section and
validates the corrected fact, source page and required reason. `domain/corrections.ts`
decides which facts can be corrected and which flags link to a section. Busy saves
disable fields and dismissal; failure keeps the draft, and late completion cannot
redirect a different screen. A successful correction returns to the latest run
while retaining the selected tab. The obsolete full-page correction guidance is removed.

`CriteriaPage` owns draft validation, save/reset and mutations;
its private editor is keyed by course/active version. Only active settings are
shown, without a history list or version-loading state. Saving retains immutable
versions internally; old results remain linked to their original settings.
Displaying this page inside the workspace does not transfer its logic into a
component.

The supplied Mantis source lives in `src/mantis/` with a provenance manifest.
`MainCard`, `AuthCard`, `AnalyticEcommerce`, `FormActions`, header/drawer/NavItem,
SimpleBar, avatar, icon buttons and loaders are shared imports. New controlled
adaptations include `TabsCard`, `TablePagination` and `SingleFileUpload`, plus the
actual template upload SVG. `CustomizedDialog` extracts the reusable chrome from
the supplied dialog example; source hashes and adaptations are documented in the
Mantis manifest/guide. Check supplied Mantis components and examples before adding
a generic UI control. Keep custom components for admissions-specific composition,
not duplicate buttons, fields, tables or modal mechanics.
Theme factories style underlying MUI controls; Mantis
itself imports MUI, so a MUI import is not evidence of a separate design system.
Avoid aliases/wrappers that merely rename every MUI primitive.

`common.tsx` supplies Page, Card, status/error/loading and confirmation
patterns. `SummaryCards` supplies values to Mantis statistics cards. `files.ts`
contains download/display helpers. EvidencePage validates document/page references
and owns original-file navigation. Applicant deletion retains confirmation.
Keyboard focus, explicit labels and table overflow stay accessible.

Domain rules, persistence, permissions, extraction boundaries, validation and audit
records belong in `src/domain/` and `src/services/`; shared Redux and RTK Query in
`src/app/`. Reuse meaningful patterns without introducing a generic table engine
that hides different feature behaviour.

The pre-commit cleanup removes obsolete content entries and the unused deletion-preview
service query. Service health uses a separate read-only HTTP probe; the old simulated
health controls remain absent. Assessment readiness is shared in `domain/types.ts`
so queues, summaries, evidence fixtures and decision forms agree about unfinished
results. Section panels accept only the values they render. Domain-specific
components still compose Mantis controls and should not be removed just because
Mantis now supplies their visual foundation.

## Services

```text
services/
  admissions.ts   The AdmissionsService port and its selected implementation
  contracts.ts    Transport-neutral requests and read models
  errors.ts       Error-message normalisation
  http/           httpAdmissions (REST adapter), backendSession, workspaceResponse, backendHealth
  files/          fileStaging, pdf, zip, batchImport, hash
  presentation/   assessmentNarrative, applicantPresentation (display-only views)
  legacy/         seed, migration (synthetic fixture data for browser tests only)
```

`admissions.ts` always selects `httpAdmissionsService`. RTK Query and PDF consumers
use this transport-neutral port. Screens retain query/command handlers; the HTTP
adapter maps commands to explicit FastAPI routes, resolves staged originals and
validates unknown server JSON with `http/workspaceResponse.ts`. There is no offline
business-data cache or fallback.

`http/backendSession.ts` owns the API path and the signed-in account ID; `http/account.ts`
owns sign-in, registration and password calls. The session itself is an HttpOnly cookie
that this code cannot read. The account ID is sent as `X-Account-Id`, so a tab still showing
a previous account is refused; it never grants access. The server session, active role and
course ownership determine permission. Account changes invalidate late read/save results.

`http/httpAdmissions.ts` coalesces concurrent workspace reads and projects the named
read models in `contracts.ts`. The server snapshot contains metadata/history,
never PDF bytes. `originalDocument` downloads authenticated PDF Blobs on demand.
`files/fileStaging.ts` keeps temporary File/ZIP references outside Redux; callers release
them in finally, including after navigation. ZIP parsing uses `files/zip.ts`; the server
independently validates every original and commits a whole batch atomically.

PostgreSQL owns users, programmes, upload_batches, rubrics, applications, documents,
audit_events and legacy programme_memberships. Applications store runs, corrections
and decisions as review_state JSONB. Membership compatibility lists do not grant
ownership. Criteria versions and original PDFs are preserved.

`presentation/assessmentNarrative.ts` and `presentation/applicantPresentation.ts` format recognised synthetic
examples without rewriting stored runs or inventing identities/results for uploads.
`http/backendHealth.ts` checks the public diagnostic endpoint with cancellation and a
ten-second timeout. That legacy mock-health contract does not verify PostgreSQL
or inference; a successful authenticated workspace read exercises database access.

`legacy/seed.ts` and `legacy/migration.ts` build and upgrade the synthetic
version-2 dataset that the browser-test fixture setup imports into PostgreSQL.
They are not imported by the production adapter. The old IndexedDB demo adapter
was removed on 9 December 2026; opening the app never creates browser sample records.

The explicit CLI `backend/app/import_browser.py` imports an exported version-2
browser backup plus original PDFs in one PostgreSQL transaction. It validates
original hashes/page counts and rejects conflicts; it is never called on startup
or exposed as an HTTP reset/import route. Actual exported user data stays outside
Git.

AI assessment is connected through authenticated FastAPI
evaluation and English-check routes. The backend worker performs PDF extraction
and sequential LangGraph/Qwen evaluation; workspace polling reads its saved
progress, evidence and results. Prompts, rubrics, model configuration and keys
stay server-side. Any uploaded applicant can be assessed when Qwen is
configured; otherwise uploads must not receive invented or presentation-fixture assessments.
See the [assessment code map](../../backend/app/assessments/README.md) and
[backend guide](../../backend/README.md) for configuration and limits.

## Hooks

Reusable React behaviour belongs here. Each hook module has a matching colocated
test; imports point to this folder directly, with no duplicate app-level exports.

| File               | Responsibility                                                         |
| ------------------ | ---------------------------------------------------------------------- |
| `useContent.ts`    | Typed selection of display copy from the content registry              |
| `useWorkspace.ts`  | Owned programmes, selected programme and per-account intake preference |
| `redux.ts`         | Typed `useAppDispatch` and `useAppSelector` bindings                   |
| `usePagination.ts` | Table page/page-size state, bounded row offsets and reset behaviour    |
| `useIsMounted.ts`  | Stable guard for state/navigation after an asynchronous operation      |

Pages own their feature queries, filters, sort rules, drafts, validation and
mutations. They pass the result count to `usePagination` and slice their own sorted
rows using its offsets. Changing page size returns to page one; filter/sort
handlers explicitly call `resetPage()`. The caller supplies a positive page size.

Use `useIsMounted()` after an `await` before updating a page or navigating. Keep
resource cleanup in `finally`, even after unmount. PDF render cancellation remains
local to each document/page effect because those inputs can change while the
component stays mounted. The mounted guard does not replace operation-specific
cancellation or service-side permission checks.

Keep one-screen controllers and feature-specific handlers in their Page file.
Extract a shared hook when the same stateful responsibility is reused across
screens. Generated RTK Query endpoint hooks stay with their definitions in
`app/api.ts`; store creation, reducers and actions stay in `app/store.ts`.

`useWorkspace` also exposes query refetch state. Route resolvers wait for an
owned programme created by a completed mutation instead of interpreting its
temporarily absent cached entry as a forbidden course. Explicit nested route
scope takes precedence over the saved selection; URL construction belongs to
the pure `app/paths.ts` helpers rather than a second selection hook.

## Content (UI copy)

Display text lives here, mirroring the file that owns it:

```text
components/auth/DemoSignIn.tsx
content/components/auth/DemoSignIn.content.ts

pages/applications/ApplicationsPage.tsx
content/pages/applications/ApplicationsPage.content.ts
```

Every page or component that owns copy reads its matching file through the same
typed hook:

```tsx
const content = useContent('demoSignIn')

<Typography>{content.signIn}</Typography>
<Button>{content.signInAction}</Button>
```

The registry in `index.ts` maps keys to content files. TypeScript checks both the
key and the fields and formatter arguments returned for that key. Register a new
file there when adding interface copy. There is no provider, asynchronous fetch
or separate hook per screen.

Registry imports and keys are alphabetised. When extracting a visual section,
move its copy to the matching content file rather than leaving unused page labels
or importing the page's content from the component. Shared domain/navigation labels
may be referenced by both content files without duplicating their text.

Store titles, descriptions, labels, help text, accessibility labels, empty-state
messages and confirmation copy here. Use named formatter functions for dynamic
sentences, passing values from the component rather than building sentence
fragments in JSX. `textValue` preserves React's handling of missing text values
when a formatter needs it. `branding.content.ts` shares the workspace name and
browser title; Vite injects the title into the HTML in development and production.

`domain/types.content.ts` holds the shared document, section, outcome and workflow
labels. Keep canonical outcome and status values in the domain models and use
labels for display, so changing copy does not change filtering or decisions.

Pages retain queries, temporary form state, validation and handlers. Content
files contain copy and presentation formatters, not admissions rules or service
calls. Applicant records, tutor notes, demo fixtures and service-returned messages
remain data. Components that only render supplied values (such as `SummaryCards`
and `FilePicker`) do not need an empty content file or an unused hook call.

## Tests

Keep a test beside the implementation it owns, using the same basename:

```text
pages/assessment/AssessmentPage.tsx
pages/assessment/AssessmentPage.test.tsx

components/assessment/DecisionForm.tsx
components/assessment/DecisionForm.test.tsx

services/files/zip.ts
services/files/zip.test.ts
```

Every application page, component, hook and runtime module has a companion.
Tests for TypeScript modules may use `.test.tsx` when they need JSX, such as
`useWorkspace.test.tsx`. Put related cases in `describe` blocks inside the companion
rather than creating names such as `ReviewPages`, `redesign` or `ownership`.

Page tests exercise screen state, queries, validation and navigation. Component
tests exercise controlled props, events, accessibility and disabled/empty states.
Service tests exercise the named module's behaviour. HTTP mapping and failure
guarantees belong in `services/http/httpAdmissions.test.ts`; server-side
transaction guarantees are tested in the backend PostgreSQL suite.

Do not add placeholder tests merely to match filenames. Static content records,
content registration, type-only contracts/declarations, `main.tsx` bootstrapping,
and supplied Mantis configuration/style factories are tested through their
consumers, TypeScript and browser checks.
`services/contracts.ts` contains types only and
is an explicit exception to the runtime companion check.
Content formatters have direct tests; the content registry is checked by
`useContent.test.tsx`. Adapted Mantis components,
navigation and utility functions have their own companion tests. Shared MUI theme
compatibility checks live in `app/theme.test.tsx`.

`src/test/` contains shared fixtures, mocks, rendering and environment setup,
not feature suites. `e2e/*.spec.ts` intentionally describes full user workflows
that span multiple source files.

Run from `frontend/`:

```sh
npm test
npm test -- src/pages/assessment/AssessmentPage.test.tsx
npm run test:coverage
npm run test:structure
```

`test:structure` rejects missing runtime companions and tests without a matching
source file. Both `test` and `test:coverage` run this check first.

### Connected PostgreSQL browser tests

Both Playwright configurations launch the server with explicit test-only CLI setup.
Set distinct `DATABASE_URL`/`TEST_DATABASE_URL` values and `UCL_BACKEND_PYTHON`.
The test URL must name an approved `_test` database. CLI setup checks this before
migrating or truncating; the normal app exposes no reset route. Each test imports
generated synthetic fixtures and accounts outside the repository. IndexedDB
is disabled in test browser contexts to verify all UI workflows use PostgreSQL.
Run browser and PostgreSQL suites sequentially against a shared test database.
Do not reuse the actual migrated applicant backup for automated tests.

## Assets

`ucl-logo.png` is the unmodified white portico-and-lettering PNG from
[UCL's Indigo design repository](https://github.com/UCL-WAMS/indigo/blob/develop/images/ucl-logo-cropped-white.png),
downloaded on 19 October 2026. `UclLogo` displays it on black to match the
[logo reference supplied by the user](https://www.cleanpng.com/png-ucl-logo-with-capitol-building-icon-wlzn45/).
The CleanPNG watermarked preview is not bundled. The image is served locally;
the frontend makes no runtime request to either source.
