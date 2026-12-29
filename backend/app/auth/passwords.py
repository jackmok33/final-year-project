"""Password rules and Argon2id hashing; plaintext never leaves this process or its caller."""

import re
import secrets
import threading
import unicodedata
from contextlib import contextmanager
from functools import cache

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

from app.api import ApiError

MIN_LENGTH, MAX_LENGTH = 8, 128
TEMPORARY_PASSWORD_HOURS = 72
# No 0/o, 1/l/i: an administrator may read a temporary password aloud.
TEMPORARY_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"

_hasher = PasswordHasher(time_cost=2, memory_cost=19456, parallelism=1)
# Each hash uses 19 MiB; a burst of sign-ins must not exhaust the API container.
_slots = threading.BoundedSemaphore(4)
_COMMON = re.compile(
    r"(?:password|passw0rd|admissions?|administrator|admin|university|college|london|ucl|"
    r"qwerty(?:uiop)?|asdfgh(?:jkl)?|zxcvbn?m?|letmein|welcome|iloveyou|changeme|secret|"
    r"login|tutor|correct|horse|battery|staple|[\d\W_])+"
)
_SEQUENCES = ("abcdefghijklmnopqrstuvwxyz", "qwertyuiopasdfghjklzxcvbnm")


@contextmanager
def _hash_slot():
    if not _slots.acquire(timeout=10):
        raise ApiError(503, "SIGN_IN_BUSY", "Sign-in is busy. Try again in a moment.")
    try:
        yield
    finally:
        _slots.release()


def _normalise(password: str) -> str:
    return unicodedata.normalize("NFKC", password)


def _has_required_characters(value: str) -> bool:
    return (
        any(c.isalpha() for c in value)
        and any(c.isdigit() for c in value)
        and any(not c.isalnum() and not c.isspace() for c in value)
    )


def _is_common(value: str) -> bool:
    if len(set(value)) < 6 or _COMMON.fullmatch(value):
        return True
    letters = re.sub(r"[\W\d_]", "", value)
    return len(letters) >= 4 and any(letters in row or letters in row[::-1] for row in _SEQUENCES)


def check_new_password(password: str, *, email: str) -> None:
    value = _normalise(password)
    if len(value) < MIN_LENGTH or not _has_required_characters(value):
        message = (
            f"Use at least {MIN_LENGTH} characters, including a letter, a number and a "
            "special character."
        )
    elif len(value) > MAX_LENGTH:
        message = f"Use at most {MAX_LENGTH} characters."
    elif _is_common(value.lower()):
        message = "This password is too easy to guess. Choose a less common one."
    elif email.lower() in value.lower():
        message = "Your password must not contain your email address."
    else:
        return
    raise ApiError(422, "PASSWORD_INVALID", message)


def hash_password(password: str) -> str:
    with _hash_slot():
        return _hasher.hash(_normalise(password))


@cache
def _unknown_account_hash() -> str:
    return _hasher.hash(secrets.token_urlsafe(32))


def verify_password(stored: str | None, password: str) -> bool:
    """Do the same work without a stored hash, so timing does not reveal who has an account."""
    if len(password) > MAX_LENGTH * 4:
        return False
    with _hash_slot():
        try:
            _hasher.verify(stored or _unknown_account_hash(), _normalise(password))
        except (VerificationError, InvalidHashError):
            return False
    return stored is not None


def needs_rehash(stored: str) -> bool:
    return _hasher.check_needs_rehash(stored)


def temporary_password() -> str:
    return "-".join("".join(secrets.choice(TEMPORARY_ALPHABET) for _ in range(5)) for _ in range(4))
