"""Save a worker's outcome even when the database is briefly unavailable."""

import asyncio
import logging
from collections.abc import Callable

from app.api import ApiError

logger = logging.getLogger(__name__)
# About two minutes in total, which covers a database restart.
RETRY_DELAYS = (1, 2, 5, 15, 30, 60)


async def save_outcome(save: Callable[[], None]) -> None:
    """One assessment takes minutes of model time, so a short outage must not discard it."""
    for delay in RETRY_DELAYS:
        try:
            return save()
        except ApiError:
            logger.warning("The result could not be saved. Trying again in %s seconds.", delay)
            await asyncio.sleep(delay)
    save()
