"""SQLAlchemy model for tutor/admin accounts."""

from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, CheckConstraint, DateTime, Index, String, Text, func, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base, new_id

if TYPE_CHECKING:
    from app.models.application import Application
    from app.models.programme import Programme
    from app.models.programme_membership import ProgrammeMembership


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("name ~ '[^[:space:]]'", name="name_nonblank"),
        CheckConstraint(
            "email <> '' AND email !~ '(^[[:space:]]|[[:space:]]$)' AND email = lower(email)",
            name="email_normalized",
        ),
        CheckConstraint("is_tutor OR is_admin", name="has_role"),
        CheckConstraint("NOT (approval_pending AND active)", name="pending_inactive"),
        CheckConstraint(
            "NOT is_central_admin OR (is_admin AND active)", name="central_admin_active"
        ),
        # At most one row can hold true.
        Index(
            "uq_users_central_admin",
            "is_central_admin",
            unique=True,
            postgresql_where=text("is_central_admin"),
        ),
    )

    id: Mapped[str] = mapped_column(String(200), primary_key=True, default=new_id)
    name: Mapped[str] = mapped_column(Text)
    email: Mapped[str] = mapped_column(Text, unique=True)
    is_tutor: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    is_admin: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    can_publish_criteria: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    # Requested by the person themselves and not yet approved by an administrator.
    approval_pending: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    # The one account that can create, change or remove other administrators.
    is_central_admin: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    # Argon2id. Empty until a password is issued, and such an account cannot sign in.
    password_hash: Mapped[str | None] = mapped_column(Text)
    # Set while the password was issued by an administrator and must be replaced.
    temporary_password_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    memberships: Mapped[list[ProgrammeMembership]] = relationship(
        back_populates="user", passive_deletes="all"
    )
    created_programmes: Mapped[list[Programme]] = relationship(
        back_populates="creator", passive_deletes="all"
    )
    submitted_applications: Mapped[list[Application]] = relationship(
        back_populates="creator", passive_deletes="all"
    )
