"""Process one queued English-test check. The assessment worker calls this between runs."""

import asyncio
import logging

from app.api import ApiError
from app.assessments.english_test.graph import EnglishTestWorkflow
from app.assessments.english_test.jobs import claim, finish, load_report
from app.assessments.flow.config import AssessmentConfig
from app.assessments.shared.saving import save_outcome
from app.error_log import describe_error
from app.inference.client import InferenceError

logger = logging.getLogger(__name__)


async def run_one(sessions, config: AssessmentConfig, workflow: EnglishTestWorkflow) -> bool:
    check = claim(sessions)
    if check is None:
        return False
    outcome = {}
    try:
        contents, pages = load_report(sessions, check, config)
        outcome["outcome"] = await workflow.evaluate(contents, pages)
    except asyncio.CancelledError:
        finish(sessions, check, error="interrupted")
        raise
    except Exception as error:
        logger.warning("English-test check %s failed: %s", check.id, describe_error(error))
        outcome["error"] = _reason(error)
    await save_outcome(lambda: finish(sessions, check, **outcome))
    return True


def _reason(error: Exception) -> str:
    if isinstance(error, TimeoutError):
        return "timeout"
    if isinstance(error, InferenceError):
        return "timeout" if error.status_code == 504 else "unavailable"
    return "source_unavailable" if isinstance(error, ApiError) else "processing_error"
