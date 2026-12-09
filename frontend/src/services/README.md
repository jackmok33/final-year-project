# Service boundary

```text
services/
  admissions.ts   The AdmissionsService port and its selected implementation
  contracts.ts    Transport-neutral requests and read models
  errors.ts       Error-message normalisation
  http/           httpAdmissions (REST adapter), backendSession, workspaceResponse, backendHealth
  files/          fileStaging, pdf, zip, batchImport
  presentation/   assessmentNarrative, applicantPresentation (display-only views)
  legacy/         demo.ts + demo/, storage, seed, migration, evaluation, backend (test fixtures only)
```

`admissions.ts` always selects `httpAdmissionsService`. RTK Query and PDF consumers
use this transport-neutral port. Screens retain query/command handlers; the HTTP
adapter maps commands to explicit FastAPI routes, resolves staged originals and
validates unknown server JSON with `http/workspaceResponse.ts`. There is no offline
business-data cache or fallback.

`http/backendSession.ts` owns the per-tab access token and API URL. It sends Bearer
credentials without cookies and never stores applicant records. The frontend
userId guards stale results only; server token identity, active role and course
ownership determine permission. Account changes invalidate late read/save results.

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

The old `legacy/` modules (`demo.ts`, `demo/`, `storage.ts`, `migration.ts`, `seed.ts`,
`evaluation.ts` and `backend.ts`) remain for regression fixtures and legacy migration verification.
They are not imported by the production adapter or included in the running app's
persistence flow. `createSeed` is used only by isolated browser-test fixture setup;
opening the app never creates or migrates browser sample records.

The explicit CLI `backend/app/import_browser.py` imports an exported version-2
browser backup plus original PDFs in one PostgreSQL transaction. It validates
original hashes/page counts and rejects conflicts; it is never called on startup
or exposed as an HTTP reset/import route. Actual exported user data stays outside
Git.

The opt-in synthetic assessment pilot is connected through authenticated FastAPI
evaluation and English-check routes. The backend worker performs PDF extraction
and sequential LangGraph/Qwen evaluation; workspace polling reads its saved
progress, evidence and results. Prompts, rubrics, model configuration and keys
stay server-side. Only explicitly allowlisted synthetic PDFs can enter the pilot;
other uploads must not receive invented or presentation-fixture assessments.
See the [assessment code map](../../../backend/app/assessments/README.md) and
[backend guide](../../../backend/README.md) for configuration and limits.
