"""Process full assessment jobs locally using the private Qwen endpoint."""

import asyncio
import logging
import signal

from app.api import ApiError
from app.assessments.english_test.config import PilotConfig, load_pilot_config
from app.assessments.english_test.graph import EnglishTestWorkflow
from app.assessments.english_test.worker import run_one as run_english_check
from app.assessments.flow.config import load_assessment_config
from app.assessments.flow.jobs import claim, finish, load_inputs
from app.assessments.flow.orchestrator import AssessmentWorkflow
from app.db import create_db_engine, session_factory
from app.inference.call_log import record_calls
from app.inference.client import InferenceClient, InferenceError
from app.inference.config import load_inference_config

logger = logging.getLogger(__name__)


async def run_one(sessions, config, workflow, *, check_connection=None):
    job = claim(sessions)
    if job is None:
        return False
    served_model = None
    # Calls are saved with failed jobs too, because failures need the most explanation.
    with record_calls() as calls:

        def save(**outcome):
            finish(sessions, job, calls=calls, served_model=served_model, **outcome)

        try:
            if job.inputs["workflowHash"] != workflow.fingerprint:
                raise ValueError("Restart the worker after changing the prompts or rubrics.")
            documents, criteria = load_inputs(sessions, job, config)
            if check_connection is not None:
                served_model = await check_connection()
            result = await workflow.evaluate(documents, criteria)
        except asyncio.CancelledError:
            save(error="The assessment worker was interrupted.")
            raise
        except (ApiError, ValueError, TimeoutError):
            save(error="The assessment could not finish. Check sources and retry.")
        except InferenceError:
            save(error="Qwen is unavailable. Check the model connection and retry.")
        except Exception:
            logger.warning("The assessment could not be processed.")
            save(error="The assessment worker failed. Retry the evaluation.")
        else:
            save(result=result)
    return True


async def run():
    config = load_assessment_config()
    inference = load_inference_config().connection
    if not config.document_hashes or inference is None or inference.provider != "qwen":
        raise SystemExit("Configure synthetic PDF hashes and the private Qwen endpoint.")
    engine = create_db_engine()
    try:
        sessions = session_factory(engine)
        async with InferenceClient(inference) as client:
            workflow = AssessmentWorkflow(client)
            english_workflow = EnglishTestWorkflow(client)
            english_pilot = PilotConfig(
                config.document_hashes | load_pilot_config().document_hashes,
                config.model_version,
            )
            while True:
                try:
                    if await run_one(
                        sessions, config, workflow, check_connection=client.check_model
                    ):
                        continue
                    if await run_english_check(sessions, english_pilot, english_workflow):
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
    try:
        asyncio.run(run_until_stopped())
    except KeyboardInterrupt:
        pass
