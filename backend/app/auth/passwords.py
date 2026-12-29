"""Password rules and Argon2id hashing; plaintext never leaves this process or its caller."""

import re
import secrets
import threading
import unicodedata
from contextlib import contextmanager
from functools import cache

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from zxcvbn import zxcvbn

from app.api import ApiError

MIN_LENGTH, MAX_LENGTH = 8, 128
TEMPORARY_PASSWORD_HOURS = 72
# No 0/o, 1/l/i: an administrator may read a temporary password aloud.
TEMPORARY_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"

SITE_WORDS = ("ucl", "admission", "admissions", "ucladmissions", "tutor")

_hasher = PasswordHasher(time_cost=2, memory_cost=19456, parallelism=1)
# Each hash uses 19 MiB; a burst of sign-ins must not exhaust the API container.
_slots = threading.BoundedSemaphore(4)
# zxcvbn scores from 0 (guessed at once) to 4. Sign-in also pauses repeated guesses.
MIN_STRENGTH = 2
# zxcvbn keeps each person's details in one shared dictionary, so check one password at a time.
_strength_lock = threading.Lock()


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


def check_new_password(password: str, *, name: str, email: str) -> None:
    value = _normalise(password)
    if len(value) < MIN_LENGTH or not _has_required_characters(value):
        message = (
            f"Use at least {MIN_LENGTH} characters, including a letter, a number and a "
            "special character."
        )
    elif len(value) > MAX_LENGTH:
        message = f"Use at most {MAX_LENGTH} characters."
    else:
        # The person's own details and this site's words are easy guesses too.
        guesses = [
            email,
            "".join(name.split()),
            *re.findall(r"\w+", f"{name} {email}"),
            *SITE_WORDS,
        ]
        with _strength_lock:
            # The first 72 characters are all that zxcvbn accepts, and enough to judge.
            result = zxcvbn(value[:72], user_inputs=guesses)
        if result["score"] >= MIN_STRENGTH:
            return
        reason = result["feedback"]["warning"] or "This password is easy to guess."
        message = f"{reason} Choose a different password."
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
