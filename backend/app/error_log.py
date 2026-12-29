"""Describe an error for the server log without copying applicant data into it."""

import traceback
from pathlib import Path

APP_DIR = Path(__file__).parent


def describe_error(error: BaseException) -> str:
    """Error type, database code and our own line numbers. Messages can quote saved values."""
    parts = [type(error).__name__]
    original = getattr(error, "orig", None)
    if original is not None:
        parts.append(f"from {type(original).__name__}")
        if code := getattr(original, "sqlstate", None):
            parts.append(f"SQLSTATE {code}")
        if constraint := getattr(getattr(original, "diag", None), "constraint_name", None):
            parts.append(f"constraint {constraint}")
    if code := getattr(error, "code", None):
        parts.append(f"code {code}")
    calls = [
        f"{Path(frame.filename).relative_to(APP_DIR.parent)}:{frame.lineno} in {frame.name}"
        for frame in traceback.extract_tb(error.__traceback__)
        if Path(frame.filename).is_relative_to(APP_DIR)
    ]
    return ", ".join(parts) + (f" at {' > '.join(calls)}" if calls else "")
