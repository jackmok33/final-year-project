# Admission Review System

Final-year project: a decision-support tool for reviewing postgraduate
applications. Tutors upload applicant PDFs, an AI assessment pipeline (Qwen,
five specialist agents) returns structured evidence and scores, and the tutor
records the final decision. Example courses, rubrics and assessments are
synthetic, not UCL admissions policy.

## Where things are

```text
frontend/          React + TypeScript + Vite app (MUI / Mantis template)
  src/             Code, see frontend/src/README.md for the folder-by-folder guide
  e2e/             Playwright browser workflows
backend/           FastAPI + PostgreSQL API and the LangGraph assessment worker
  app/             Code, see backend/README.md ("Where to find the code")
  app/assessments/ AI specialists, orchestration and review API (own README)
  alembic/         Database migrations
  tests/           pytest suite (PostgreSQL tests are opt-in)
deploy/            Hosted AWS demo and Qwen runbooks (local, partly untracked)
docs/
  verification/    Dated test and live-model evidence
  planning/        Project plan, requirements, brief and course guidelines (local)
  design/          Architecture diagrams and Figma scripts (local)
  scripts/         Render the planning documents to PDF in output/
AGENTS.md          Conventions for coding agents; read before editing
```

## Quick start

```sh
# Backend (from backend/): packages, PostgreSQL, migrations, demo accounts, API
python3 -m venv ../.venv && source ../.venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env            # then fill in real local credentials
docker compose up -d --wait
alembic upgrade head
python -m app.seed
python -m app.auth.central_admin --email you@example.org --name "Your name"
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000

# Frontend (from frontend/, Node 24+)
npm ci
npm run dev -- --port 5173 --strictPort
```

See [frontend/README.md](frontend/README.md) and [backend/README.md](backend/README.md)
for accounts, workflows, the assessment worker and all checks.

GitHub runs the backend and frontend checks on every pull request
(`.github/workflows/checks.yml`). The browser tests run by hand.
