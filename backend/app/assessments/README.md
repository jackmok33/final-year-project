# Assessment code

Each specialist owns its active prompt and rubric. `shared/` contains mechanics
used by several specialists, and `flow/` owns the complete workflow and its jobs.

```text
assessments/
  academic/
    academic-v2.md                Academic instructions
    rubric-v1.json                Academic criterion weights and levels
    image-extract-v2.md           Opt-in visual fact-reading instructions
    image-judge-v1.md             Visual academic judgement instructions
    schemas.py, pdf_images.py     Typed facts and text-free page rendering
    reading_filter.py             Removes facts that are not the applicant's own record
    workflow.py, preview.py       Image graph and explicit academic-only experiment
  cv/
    cv-v2.md                      Active CV instructions
    rubric-v1.json                Active CV criterion weights and levels
  statement/
    statement-v2.md               Personal-statement instructions
    rubric-v1.json                Statement criterion weights and levels
  references/
    references-v2.md              Reference instructions
    rubric-v1.json                Reference criterion weights and levels
  english_test/
    ielts-academic-v1.md          IELTS extraction instructions
    graph.py                      Preparation, extraction and validation graph
    schemas.py                    Report schemas and deterministic eligibility rule
    pdf_page.py                   English report rendering and score-area cropping
    config.py, jobs.py,
    worker.py                     Standalone English-check configuration and jobs
  shared/
    contracts.py                  Criteria, judgements and source evidence schemas
    documents.py                  Immutable original-document input
    specialist.py                 Shared extract, verify, judge and score execution
    rubrics.py                    Load each scored agent's prompt and rubric
    rubric-context-v1.json        Shared rubric version, demo status and capabilities
    pdf_preparation.py            Bounded child processes, page encoding and rendering
    pdf_pages.py                  Bounded page preparation for scored specialists
    corrections.py                Tutor corrections as evidence for one specialist
    prompts/                      Shared extraction, judgement and correction instructions
  baseline/
    single-agent-v1.md            Extra instructions for the single-agent comparison
    workflow.py                   One agent for all four sections; experiments only
  flow/
    orchestrator.py               Parallel LangGraph and aggregate scoring/routing
    summary-v2.md                 Overall qualitative summary instructions
    schemas.py                    Workflow version and summary response schema
    config.py                     Whether Qwen is connected, and the workflow fingerprint
    jobs.py                       Owned queue, leases and atomic result persistence
    worker.py                     Process full assessments and standalone English checks
  review/
    routes.py, service.py         Saved assessments, corrections and tutor decisions
    schemas.py                    Assessment run, decision and correction contracts
    mock.py, mock_routes.py       Scripted sample assessments, used when no model is connected
```

## Following an assessment

An upload (`workspace/applications.py`) queues a full assessment for each applicant, and
`review/routes.py` queues a repeat, both through `flow/jobs.py`. The worker
loads its pinned documents and course criteria, then invokes the orchestrator.
Academic, CV, statement and references each use `SectionWorkflow` in
`shared/specialist.py` with their own prompt and rubric. This keeps evidence
verification and score arithmetic consistent without duplicate Python
implementations for every agent. The English
agent keeps its specialised report schema and eligibility graph.

For each scored agent, its Markdown instructions are combined with the shared
extraction or judgement instructions. Its JSON rubric contains criterion weights
and explicitly numbered levels. The shared rubric context supplies the demo
version and general capability list. Programme weights and admission thresholds
remain versioned course criteria in PostgreSQL; they are separate from the
weights within an agent's rubric.

Scored-agent prompts share one version (`PROMPT_VERSION` in `shared/rubrics.py`,
currently v2); rubrics keep their own version. Each request carries a JSON schema
that vLLM enforces while decoding, and Pydantic validates the reply afterwards.
A rejected reply gets one repair request; busy or unreachable endpoints are retried
twice. Unmatched quotes and pages without text are excluded and noted rather than
discarding the section. Up to two pages that the model cannot read are skipped too,
and a critical flag then sends the application to a tutor. The judge sees verified
quotes with nearby page text.

The graph starts the specialists together, but Qwen answers one request at a time, so
their calls run one after another. `baseline/workflow.py` replaces only the four
specialist nodes and is used by [workflow comparisons](../../README.md#comparing-workflows).

The orchestrator collects section results and the separate English eligibility
check. Python calculates the overall score and routes the recommendation. Qwen
generates the qualitative summary. The job saves the completed result with source,
model, rubric and prompt provenance before the frontend reads it.

## Active agent assets

The full workflow has one active CV implementation. Edit `cv/cv-v2.md` and
`cv/rubric-v1.json` to change its specialist instructions and rubric.

The earlier two-agent Python workflow and its developer preview were retired.
Use `python -m tests.full_assessment_preview` from `backend/` for the current
five-agent preview. Add `--live` only when deliberately testing against Qwen.
The worker command remains `python -m app.assessments.flow.worker`.

The workflow fingerprint hashes logical prompt contents and the assembled rubric
bundle. Moving these assets between folders preserves the fingerprint; changing
an active prompt or rubric changes it. Restart the worker after editing active
assets so queued inputs and the loaded workflow agree. Original PDFs, prior
assessment histories and database/API contracts are unaffected by this layout.

## Academic page-image pilot

`ASSESSMENT_ACADEMIC_IMAGES=true` selects `academic/workflow.py` for the academic
node only. Default false preserves the existing route for comparison. Restart
API and worker together; the input mode and image prompts enter the job fingerprint.
The ownership checks still apply.

The pilot renders pages with PDFium at at most 1,536 pixels per edge, with no
embedded-text extraction. It sends one page image per Qwen request. If the
model reports unreadable fields, it reads overlapping top/bottom crops before
judging. Facts include short printed descriptions of modules, projects and
dissertations (`applied_study`), because the rubric's higher levels need described
study or application, not titles. Every reply has typed result kind, value, scale, scope and source wording;
Python supplies document ID, page, region and evidence IDs. GPA, WAM/AAM, stage
averages and classifications stay distinct in the saved `section.academic` record.
Before validation, `reading_filter.py` removes four kinds of reading seen in the first
live runs: the course being applied for, bare dates given as completion status,
definitions given as results, and English-language test scores. The record counts them.
It also treats a page as academic when it supplies the applicant's qualification.
Printed forms of one UK degree class, such as 2:1 and Upper Second, compare as equal.
There is no text-substring or percentage-regex gate. These are visual model
readings, not independently verified transcriptions: page citations enable tutor
checking, and schema validation cannot prove that a printed number was read correctly.

Incomplete, conflicting or unknown completion routes eligibility to review while
a supported section score may still be calculated. Only an unambiguous explicit
final percentage can populate the legacy `extractedGrade` projection; GPA is never
converted. Facts survive a rejected judgement. The final judge sees the extracted
facts, not all source page images; an erroneous visual reading can therefore still
affect scoring. Inspect field accuracy before interpreting scores. Python retains
score arithmetic and the existing illustrative rubric; no course policy is invented.

For an academic-only experiment, supply a saved CourseCriteria JSON and an unused
private output directory (no database is read or written):

```sh
python -m app.assessments.academic.preview --live \
  --transcript /path/to/transcript.pdf --form /path/to/application-form.pdf \
  --criteria /path/to/course-criteria.json --output /path/to/new-private-results
```

The explicit `--live` flag is required. The output records structured facts,
judgements, per-call responses, usage and source/version hashes. It must remain
outside Git. Generation uses the existing private Qwen connection. Image reads
are non-thinking, with at most 1,536 output tokens and a 2 MiB PNG. The higher
resolution/output allowance is explicit `document_mode`; other requests retain
the 1,024-pixel/512-token defaults. Optional judgement thinking remains independent.

## Optional judgement thinking

`QWEN_JUDGEMENT_THINKING=true` enables thinking only for scored specialist
judgements. Extraction, IELTS and the summary remain non-thinking. Defaults stay
false. The vLLM service needs `--reasoning-parser qwen3`; restart its container
when changing this server flag, and restart backend workers after changing the
client setting. The generation profile is part of the workflow fingerprint, so
queued jobs from a different mode are rejected instead of silently mixed.

The initial profile allows 1,024 thinking tokens and 2,048 total generated tokens,
with temperature 0.6, top-p 0.95, top-k 20 and seed 0. It must fit the deployed
8,192-token context together with the input. These settings change sampling as
well as enable thinking; comparisons are profile comparisons, not proof that
thinking alone caused a score difference. Final JSON still passes schema and
evidence checks; missing separate reasoning or truncated output is a failure.
Raw reasoning is not included in the normal HTTP assessment result.

The client queues Qwen requests one at a time before starting each HTTP deadline, so
graph nodes do not use up their timeouts while waiting for the single GPU. The thinking
profile always keeps this limit. Longer replies, including thinking, automatically get
a longer deadline; generation and workflow deadlines remain bounded.
