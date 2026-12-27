"""Load each specialist's active assets into the shared scoring context."""

import json
from pathlib import Path

from app.assessments.shared.contracts import SECTION_KEYS

ASSESSMENTS_ROOT = Path(__file__).parent.parent
# Prompt files share one version; rubrics are versioned separately in their context file.
PROMPT_VERSION = "v2"


def agent_prompts() -> dict[str, Path]:
    return {key: ASSESSMENTS_ROOT / key / f"{key}-{PROMPT_VERSION}.md" for key in SECTION_KEYS}


def shared_prompts() -> list[Path]:
    root = ASSESSMENTS_ROOT / "shared/prompts"
    return [root / f"{stage}-{PROMPT_VERSION}.md" for stage in ("extract", "judge")]


def summary_prompt() -> Path:
    return ASSESSMENTS_ROOT / f"flow/summary-{PROMPT_VERSION}.md"


def baseline_prompt() -> Path:
    return ASSESSMENTS_ROOT / "baseline/single-agent-v1.md"


def load_rubrics() -> dict:
    context = json.loads((ASSESSMENTS_ROOT / "shared/rubric-context-v1.json").read_text())
    return {
        **context,
        **{
            key: json.loads((ASSESSMENTS_ROOT / key / "rubric-v1.json").read_text())
            for key in SECTION_KEYS
        },
    }
