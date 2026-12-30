"""Alembic migration environment: points Alembic at the SQLAlchemy models and database URL."""

from logging.config import fileConfig

from alembic import context
from app import models  # noqa: F401 -- register the five tables
from app.db import Base, create_db_engine, get_database_url

config = context.config
if config.config_file_name is not None:
    # Keep the app loggers on when tests run migrations in the same process.
    fileConfig(config.config_file_name, disable_existing_loggers=False)

target_metadata = Base.metadata


def run_migrations_offline() -> None:
    context.configure(
        url=config.attributes.get("database_url") or get_database_url(),
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        compare_type=True,
        compare_server_default=True,
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    # Tests supply their guarded URL without modifying the development environment.
    engine = create_db_engine(config.attributes.get("database_url"))
    try:
        with engine.connect() as connection:
            context.configure(
                connection=connection,
                target_metadata=target_metadata,
                compare_type=True,
                compare_server_default=True,
            )
            with context.begin_transaction():
                context.run_migrations()
    finally:
        engine.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
