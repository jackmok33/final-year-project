"""Sign-in, registration and password-change requests, and the signed-in account."""

from typing import Annotated, Literal

from pydantic import Field

from app.api import ApiModel

EMAIL_PATTERN = r"^[^\s@]+@[^\s@]+\.[^\s@]+$"
PersonName = Annotated[str, Field(min_length=1, max_length=100)]
Email = Annotated[str, Field(min_length=3, max_length=320, pattern=EMAIL_PATTERN)]
# The rules for a new password live in passwords.py, which gives people a useful message.
Password = Annotated[str, Field(min_length=1, max_length=1000, repr=False)]


class SignInRequest(ApiModel):
    email: Annotated[str, Field(max_length=320)]
    password: Password


class RegistrationRequest(ApiModel):
    name: PersonName
    email: Email
    password: Password


class PasswordChange(ApiModel):
    current_password: Password
    new_password: Password


class SignedInAccount(ApiModel):
    id: str
    name: str
    email: str
    roles: list[Literal["tutor", "admin"]]
    must_change_password: bool
