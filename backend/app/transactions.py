"""The transaction boundaries used by database-backed operations."""

import logging
from collections.abc import Iterator
from contextlib import contextmanager

from sqlalchemy import text
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session, sessionmaker

from app.api import ApiError
from app.error_log import describe_error

logger = logging.getLogger(__name__)


@contextmanager
def transaction(sessions: sessionmaker[Session]) -> Iterator[Session]:
    try:
        with sessions.begin() as session:
            session.execute(text("SET LOCAL statement_timeout = '15s'"))
            session.execute(text("SET LOCAL lock_timeout = '5s'"))
            yield session
    except SQLAlchemyError as error:
        if isinstance(error, IntegrityError) and getattr(
            getattr(error.orig, "diag", None), "constraint_name", None
        ) == ("uq_documents_application_type"):
            raise ApiError(
                409, "DOCUMENT_TYPE_EXISTS", "This application already has that document type."
            ) from None
        logger.error("Database operation failed: %s", describe_error(error))
        raise ApiError(
            503,
            "DOCUMENT_STORAGE_UNAVAILABLE",
            "Document storage could not complete the request.",
        ) from None


@contextmanager
def read_transaction(sessions: sessionmaker[Session]) -> Iterator[Session]:
    """Read one consistent view without locks, so screens that refresh never block a save."""
    with transaction(sessions) as session:
        session.execute(text("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY"))
        session.info["read_only"] = True
        yield session
