"""Process queued assessments using the private Qwen endpoint."""

import asyncio
import logging
import signal

from app.api import ApiError
from app.assessments.english_test.graph import EnglishTestWorkflow
from app.assessments.english_test.worker import run_one as run_english_check
from app.assessments.flow.config import load_assessment_config
from app.assessments.flow.jobs import claim, finish, load_inputs
from app.assessments.flow.orchestrator import AssessmentWorkflow
from app.assessments.shared.saving import save_outcome
from app.db import create_db_engine, session_factory
from app.error_log import describe_error
from app.inference.call_log import record_calls
from app.inference.client import InferenceClient, InferenceError
from app.inference.config import load_inference_config

logger = logging.getLogger(__name__)


async def run_one(sessions, config, workflow, *, check_connection=None):
    job = claim(sessions)
    if job is None:
        return False
    logger.info("Assessment %s started.", job.id)
    served_model = None
    # Calls are saved with failed jobs too, because failures need the most explanation.
    with record_calls() as calls:

        def save(outcome):
            finish(sessions, job, calls=calls, served_model=served_model, **outcome)

        try:
            if job.inputs["workflowHash"] != workflow.fingerprint:
                raise ValueError("Restart the worker after changing the prompts or rubrics.")
            documents, criteria, corrections = load_inputs(sessions, job, config)
            if check_connection is not None:
                served_model = await check_connection()
            outcome = {"result": await workflow.evaluate(documents, criteria, **corrections)}
        except asyncio.CancelledError:
            save({"error": "The assessment worker was interrupted."})
            raise
        except Exception as error:
            logger.warning("Assessment %s failed: %s", job.id, describe_error(error))
            outcome = {"error": _reason(error)}
        await save_outcome(lambda: save(outcome))
    logger.info("Assessment %s finished.", job.id)
    return True


def _reason(error: Exception) -> str:
    """What the tutor is told. The details stay in the worker's log."""
    if isinstance(error, InferenceError):
        return "Qwen is unavailable. Check the model connection and retry."
    if isinstance(error, (ApiError, ValueError, TimeoutError)):
        return "The assessment could not finish. Check sources and retry."
    return "The assessment worker failed. Retry the evaluation."


async def run_next(sessions, config, workflow, english_workflow, check_connection) -> bool:
    """Do one of each kind, so a quick English check never waits for the whole queue."""
    checked = await run_english_check(sessions, config, english_workflow)
    assessed = await run_one(sessions, config, workflow, check_connection=check_connection)
    return checked or assessed


async def run():
    config = load_assessment_config()
    inference = load_inference_config().connection
    if not config.enabled:
        raise SystemExit("Configure the private Qwen endpoint before starting the worker.")
    engine = create_db_engine()
    try:
        sessions = session_factory(engine)
        async with InferenceClient(inference) as client:
            workflow = AssessmentWorkflow(client)
            english_workflow = EnglishTestWorkflow(client)
            logger.info("Waiting for assessments.")
            while True:
                try:
                    if await run_next(
                        sessions, config, workflow, english_workflow, client.check_model
                    ):
                        continue
                except ApiError:
                    logger.warning("Assessment storage is unavailable. The worker will retry.")
                await asyncio.sleep(1)
    finally:
        engine.dispose()


async def run_until_stopped():
    """Docker/EC2 shutdown cancels the current job while PostgreSQL is still up."""
    task = asyncio.create_task(run())
    loop = asyncio.get_running_loop()
    registered = False
    try:
        loop.add_signal_handler(signal.SIGTERM, task.cancel)
        registered = True
    except NotImplementedError:  # Windows development; the hosted worker runs Linux.
        pass
    try:
        await task
    except asyncio.CancelledError:
        pass
    finally:
        if registered:
            loop.remove_signal_handler(signal.SIGTERM)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    try:
        asyncio.run(run_until_stopped())
    except KeyboardInterrupt:
        pass
