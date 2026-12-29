"""Sign-in rules that need no database: passwords, cookies, same-origin checks and safe failures."""

import subprocess
import sys

import pytest
from fastapi.testclient import TestClient

from app.api import ApiError
from app.auth import passwords
from app.auth.passwords import check_new_password, hash_password, verify_password
from app.main import create_app
from tests.document_fixtures import SITE, UPLOAD_PATH, auth

SIGN_IN = "/api/v1/auth/sign-in"
GOOD = "violet kettle orbit"


def test_hashes_are_salted_argon2id_and_verify_only_the_same_password():
    first, second = hash_password(GOOD), hash_password(GOOD)
    assert first.startswith("$argon2id$") and first != second and GOOD not in first
    assert verify_password(first, GOOD)
    assert not verify_password(first, GOOD + " ")
    assert not verify_password(None, GOOD)
    assert not verify_password("not a hash", GOOD)
    # Composed and decomposed accents are the same password on different keyboards.
    assert verify_password(hash_password("caf\u00e9 kettle orbit"), "cafe\u0301 kettle orbit")


@pytest.mark.parametrize(
    "password",
    [
        "Viole7!",
        "Violet77",
        "Violet!!",
        "1357924!",
        "Violet 77",
        "Violet7!" * 17,
        "aaaaaaaa1!",
        "Password1!",
        "Password12345678!",
        "UCLadmissions2026!",
        "Qwerty123!",
        "Abcdefg1!",
        "9!Poiuytr",
        "tutor@example.test 1",
    ],
)
def test_weak_new_passwords_are_refused(password):
    with pytest.raises(ApiError) as error:
        check_new_password(password, email="tutor@example.test")
    assert error.value.code == "PASSWORD_INVALID"
    assert password not in error.value.message


def test_ordinary_long_and_temporary_passwords_are_accepted():
    for password in ("Violet7!", "\u00e9toile7?", "Violet7!" * 16):
        check_new_password(password, email="tutor@example.test")
    issued = {passwords.temporary_password() for _ in range(50)}
    assert len(issued) == 50
    for password in issued:
        check_new_password(password, email="tutor@example.test")


def test_signed_out_requests_never_open_the_database(client):
    for headers in ({}, {"Authorization": "Bearer " + "y" * 60}, {"Cookie": "ucl-session=x"}):
        response = client.get(UPLOAD_PATH, headers=headers)
        assert response.status_code == 401
        assert response.headers["Cache-Control"] == "private, no-store"
    assert client.get("/api/v1/auth/session").status_code == 401
    assert client.app.state.document_database is None


@pytest.mark.parametrize(
    "headers",
    [
        {},
        {"Origin": "https://attacker.example"},
        {"Origin": "null"},
        {"Origin": SITE, "Sec-Fetch-Site": "cross-site"},
        {"Origin": SITE, "Sec-Fetch-Site": "same-site"},
    ],
)
def test_changes_from_another_website_are_refused_before_the_database(client, headers):
    body = {"email": "a@example.test", "password": GOOD}
    assert client.post(SIGN_IN, json=body, headers=headers).status_code == 403
    cookie = {"Cookie": auth()["Cookie"], **headers}
    response = client.post("/api/v1/programmes", json={"name": "x"}, headers=cookie)
    assert response.json()["detail"]["code"] == "CROSS_SITE_REQUEST"
    assert client.app.state.document_database is None


def test_invalid_and_oversized_sign_in_requests_do_not_repeat_the_password(client):
    secret = "do not repeat me"
    response = client.post(SIGN_IN, json={"password": secret}, headers={"Origin": SITE})
    assert response.status_code == 422 and secret not in response.text
    response = client.post(SIGN_IN, content=b"x" * 20000, headers={"Origin": SITE})
    assert response.status_code == 413
    response = client.post(SIGN_IN, content=iter([b"x"]), headers={"Origin": SITE})
    assert response.status_code == 413


def test_invalid_database_configuration_returns_safe_503(monkeypatch, client):
    monkeypatch.setenv("DATABASE_URL", "private-invalid-database-url")
    response = client.get(UPLOAD_PATH, headers=auth())
    assert response.status_code == 503
    assert "private-invalid" not in response.text
    assert client.app.state.document_database is None


def test_startup_does_not_import_the_database():
    result = subprocess.run(
        [
            sys.executable,
            "-c",
            "import sys; from fastapi.testclient import TestClient; "
            "from app.main import create_app; "
            "c=TestClient(create_app()); c.__enter__(); "
            "assert c.get('/api/v1/health').status_code==200; "
            "assert 'app.db' not in sys.modules and 'sqlalchemy' not in sys.modules; "
            "c.__exit__(None,None,None)",
        ],
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stderr


def test_plain_http_cookie_is_read_only_on_this_computer():
    cookie = {"Cookie": "ucl-session=" + "x" * 43}
    with TestClient(create_app(), base_url="http://hosted.example") as hosted:
        assert hosted.get("/api/v1/me", headers=cookie).status_code == 401
        assert hosted.app.state.document_database is None
