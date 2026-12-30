"""Read server settings from backend/.env, with the process environment taking precedence."""

import os
from pathlib import Path

from dotenv import dotenv_values

BACKEND_DIR = Path(__file__).resolve().parents[1]
ENV_FILE = BACKEND_DIR / ".env"


def read_settings() -> dict[str, str | None]:
    # A known file, so commands work from any directory without changing the environment.
    return {**dotenv_values(ENV_FILE), **os.environ}
