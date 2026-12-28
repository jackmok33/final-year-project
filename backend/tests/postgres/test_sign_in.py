"""PostgreSQL tests for sign-in, sessions, account requests and administrator control."""

from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select, update

from app.api import ApiError
from app.auth.central_admin import save_central_admin
from app.auth.passwords import hash_password
from app.main import create_app
from app.models import AuditEvent, SignInThrottle, User, UserSession
from app.seed import seed_demo
from tests.document_fixtures import SITE

pytestmark = pytest.mark.postgres
PASSWORD = "violet kettle orbit"
OTHER = "marble lantern drift"
TUTOR, ADMIN = "tutor@demo.ucl.local", "admin@demo.ucl.local"
SESSION = "/api/v1/auth/session"


@pytest.fixture
def browser(db_engine, db_session, monkeypatch):
    """Return a function that opens separate browsers against one running API."""
    seed_demo(db_session)
    stored = hash_password(PASSWORD)
    db_session.execute(update(User).values(password_hash=stored))
    db_session.get(User, "admin-a").is_central_admin = True
    db_session.commit()
    monkeypatch.setenv("DATABASE_URL", db_engine.url.render_as_string(hide_password=False))
    with TestClient(create_app(), base_url=SITE) as first:

        def open_browser(base_url=SITE):
            client = TestClient(first.app, base_url=base_url)
            client.headers["Origin"] = base_url
            return client

        yield open_browser


def sign_in(client, email=TUTOR, password=PASSWORD):
    return client.post("/api/v1/auth/sign-in", json={"email": email, "password": password})


def signed_in(browser, email=TUTOR, password=PASSWORD):
    client = browser()
    response = sign_in(client, email, password)
    assert response.status_code == 200, response.text
    return client


def code(response):
    return response.json()["detail"]["code"]


def test_sign_in_sets_a_protected_cookie_and_stores_only_its_digest(browser, db_session):
    client = browser()
    response = sign_in(client, " TUTOR@demo.ucl.local ")
    assert response.json() == {
        "id": "tutor-a",
        "name": "Jack · Demo tutor",
        "email": TUTOR,
        "roles": ["tutor"],
        "mustChangePassword": False,
    }
    cookie = response.headers["set-cookie"]
    assert cookie.startswith("__Host-ucl-session=")
    for part in ("HttpOnly", "Secure", "SameSite=strict", "Path=/"):
        assert part in cookie
    assert "Domain" not in cookie and "Max-Age" not in cookie
    token = client.cookies["__Host-ucl-session"]
    assert token not in response.text
    assert db_session.scalars(select(UserSession.id)).one() != token
    assert client.get(SESSION).json()["id"] == "tutor-a"
    assert client.get("/api/v1/workspace").json()["subject"] == "tutor-a"


def test_local_development_uses_a_plain_cookie_only_for_a_loopback_page(browser):
    client = browser("http://127.0.0.1:5173")
    cookie = sign_in(client).headers["set-cookie"]
    assert cookie.startswith("ucl-session=") and "Secure" not in cookie and "HttpOnly" in cookie
    assert client.get(SESSION).status_code == 200


def test_rejected_sign_ins_do_not_reveal_which_part_was_wrong(browser, db_session):
    db_session.execute(update(User).where(User.id == "tutor-b").values(password_hash=None))
    db_session.commit()
    replies = [
        sign_in(browser(), TUTOR, OTHER),
        sign_in(browser(), "nobody@example.test", PASSWORD),
        sign_in(browser(), "tutor.b@demo.ucl.local", PASSWORD),
        sign_in(browser(), "former@demo.ucl.local", OTHER),
    ]
    assert {r.status_code for r in replies} == {401} and len({r.text for r in replies}) == 1
    # Someone who knows the password is told why the account cannot be used.
    assert code(sign_in(browser(), "former@demo.ucl.local")) == "ACCOUNT_INACTIVE"


@pytest.mark.parametrize("email", [TUTOR, "nobody@example.test"])
def test_repeated_attempts_pause_sign_in_and_then_double(browser, db_session, email):
    client = browser()
    assert [sign_in(client, email, OTHER).status_code for _ in range(6)] == [401] * 5 + [429]
    assert sign_in(client, email).status_code == 429
    row = db_session.scalars(select(SignInThrottle)).one()
    assert email not in row.id and row.attempts == 5
    assert timedelta(0) < row.paused_until - datetime.now(UTC) <= timedelta(minutes=1)
    row.paused_until = datetime.now(UTC)
    db_session.commit()
    assert sign_in(client, email, OTHER).status_code == 401
    db_session.refresh(row)
    assert row.paused_until - datetime.now(UTC) > timedelta(minutes=1)
    # Another person is unaffected.
    assert sign_in(browser(), "tutor.b@demo.ucl.local").status_code == 200


def test_a_correct_password_clears_the_count_and_parallel_guesses_are_all_counted(
    browser, db_session
):
    client = browser()
    for _ in range(4):
        sign_in(client, password=OTHER)
    assert sign_in(client).status_code == 200
    assert db_session.scalar(select(func.count()).select_from(SignInThrottle)) == 0
    with ThreadPoolExecutor(8) as threads:
        statuses = list(threads.map(lambda _: sign_in(browser(), password=OTHER), range(12)))
    assert sorted(r.status_code for r in statuses) == [401] * 5 + [429] * 7


def test_sign_out_and_a_new_sign_in_end_the_old_session(browser):
    client = signed_in(browser)
    old = client.cookies["__Host-ucl-session"]
    assert sign_in(client).status_code == 200
    stolen = browser()
    stolen.cookies.set("__Host-ucl-session", old)
    assert stolen.get(SESSION).status_code == 401
    current = client.cookies["__Host-ucl-session"]
    assert client.post("/api/v1/auth/sign-out").status_code == 204
    assert "__Host-ucl-session" not in client.cookies
    stolen.cookies.set("__Host-ucl-session", current)
    assert stolen.get("/api/v1/workspace").status_code == 401
    assert client.post("/api/v1/auth/sign-out").status_code == 204


@pytest.mark.parametrize(
    "values",
    [
        {"expires_at": datetime(2026, 1, 1, tzinfo=UTC)},
        {"last_used_at": datetime(2026, 1, 1, tzinfo=UTC)},
    ],
)
def test_sessions_end_after_the_idle_and_total_limits(browser, db_session, values):
    client = signed_in(browser)
    db_session.execute(update(UserSession).values(**values))
    db_session.commit()
    assert client.get("/api/v1/workspace").status_code == 401
    # The next sign-in also removes the expired row.
    signed_in(browser, "tutor.b@demo.ucl.local")
    assert db_session.scalars(select(UserSession.user_id)).all() == ["tutor-b"]


def test_using_a_session_keeps_it_open(browser, db_session):
    client = signed_in(browser)
    earlier = datetime.now(UTC) - timedelta(minutes=50)
    db_session.execute(update(UserSession).values(last_used_at=earlier))
    db_session.commit()
    assert client.get(SESSION).status_code == 200
    assert db_session.scalars(select(UserSession.last_used_at)).one() > earlier


def test_a_tab_showing_another_account_cannot_act_as_the_new_one(browser):
    client = signed_in(browser)
    headers = {"X-Account-Id": "tutor-b"}
    response = client.post("/api/v1/programmes", json={"name": "Wrong"}, headers=headers)
    assert (response.status_code, code(response)) == (409, "ACCOUNT_SWITCHED")
    assert client.get("/api/v1/me", headers={"X-Account-Id": "tutor-a"}).status_code == 200


def change(client, current=PASSWORD, new=OTHER):
    return client.post(
        "/api/v1/auth/password", json={"currentPassword": current, "newPassword": new}
    )


def test_changing_a_password_needs_the_old_one_and_ends_other_sessions(browser):
    client, elsewhere = signed_in(browser), signed_in(browser)
    assert code(change(client, current=OTHER)) == "CURRENT_PASSWORD_INCORRECT"
    assert code(change(client, new="too short")) == "PASSWORD_INVALID"
    assert code(change(client, new=PASSWORD)) == "PASSWORD_INVALID"
    assert elsewhere.get(SESSION).status_code == 200
    assert change(client).status_code == 200
    assert client.get(SESSION).status_code == 200
    assert elsewhere.get(SESSION).status_code == 401
    assert sign_in(browser()).status_code == 401
    assert sign_in(browser(), password=OTHER).status_code == 200


def request_account(client, email="new@example.test", name="New tutor", password=PASSWORD):
    return client.post(
        "/api/v1/auth/registrations", json={"name": name, "email": email, "password": password}
    )


def test_a_requested_account_works_only_after_approval(browser, db_session):
    visitor, admin = browser(), signed_in(browser, ADMIN)
    assert request_account(visitor, "New@Example.test").status_code == 202
    user = db_session.scalars(select(User).where(User.email == "new@example.test")).one()
    assert (user.active, user.is_admin, user.approval_pending) == (False, False, True)
    for _ in range(6):
        assert code(sign_in(visitor, "new@example.test")) == "ACCOUNT_PENDING"
    listed = next(u for u in admin.get("/api/v1/workspace").json()["users"] if u["id"] == user.id)
    assert listed["pending"] and not listed["active"] and "password" not in str(listed).lower()
    draft = {"name": "x", "email": user.email, "roles": ["tutor"], "active": True}
    assert code(admin.put(f"/api/v1/accounts/{user.id}", json=draft)) == "ACCOUNT_PENDING"
    path = f"/api/v1/accounts/{user.id}/approval"
    assert signed_in(browser).post(path).status_code == 403
    assert admin.post(path).json() == {"id": user.id}
    assert code(admin.post(path)) == "ACCOUNT_NOT_PENDING"
    assert code(admin.delete(path)) == "ACCOUNT_NOT_PENDING"
    assert sign_in(visitor, "new@example.test").json()["roles"] == ["tutor"]
    created = visitor.post("/api/v1/programmes", json={"name": "First course"})
    assert created.status_code == 201


def test_requests_cannot_take_over_or_reveal_an_existing_account(browser, db_session):
    visitor = browser()
    known, unknown = request_account(visitor, TUTOR, password=OTHER), request_account(visitor)
    assert (known.status_code, known.text) == (unknown.status_code, unknown.text)
    assert sign_in(browser(), password=OTHER).status_code == 401
    # A second request does not replace the first person's password.
    request_account(visitor, password=OTHER)
    assert code(sign_in(visitor, "new@example.test")) == "ACCOUNT_PENDING"
    extra = {"name": "x", "email": "y@example.test", "password": PASSWORD, "roles": ["admin"]}
    assert visitor.post("/api/v1/auth/registrations", json=extra).status_code == 422
    assert request_account(visitor, "short@example.test", password="short").status_code == 422
    assert request_account(visitor, "blank@example.test", name="  ").status_code == 422
    assert db_session.scalar(select(func.count()).select_from(User)) == 5


def test_a_rejected_request_is_deleted_and_waiting_requests_are_limited(
    browser, db_session, monkeypatch
):
    visitor, admin = browser(), signed_in(browser, ADMIN)
    monkeypatch.setattr("app.auth.service.MAX_PENDING_REQUESTS", 1)
    request_account(visitor)
    assert code(request_account(visitor, "second@example.test")) == "REGISTRATION_FULL"
    waiting = db_session.scalars(select(User.id).where(User.approval_pending)).one()
    assert admin.delete(f"/api/v1/accounts/{waiting}/approval").status_code == 200
    assert sign_in(visitor, "new@example.test").status_code == 401
    assert request_account(visitor, "second@example.test").status_code == 202


def test_deactivation_ends_sessions_at_once_and_reactivation_needs_a_new_sign_in(browser):
    tutor, admin = signed_in(browser), signed_in(browser, ADMIN)
    draft = {"name": "Tutor", "email": TUTOR, "roles": ["tutor"], "active": False}
    assert admin.put("/api/v1/accounts/tutor-a", json=draft).status_code == 200
    assert tutor.get("/api/v1/workspace").status_code == 401
    assert code(sign_in(browser())) == "ACCOUNT_INACTIVE"
    assert admin.put("/api/v1/accounts/tutor-a", json={**draft, "active": True}).status_code == 200
    assert tutor.get("/api/v1/workspace").status_code == 401
    assert sign_in(tutor).status_code == 200


def test_created_accounts_must_replace_their_temporary_password(browser, db_session):
    admin = signed_in(browser, ADMIN)
    draft = {"name": "Added", "email": "added@example.test", "roles": ["tutor"], "active": True}
    assert signed_in(browser).post("/api/v1/accounts", json=draft).status_code == 403
    created = admin.post("/api/v1/accounts", json=draft)
    assert created.status_code == 201
    assert admin.post("/api/v1/accounts", json=draft).status_code == 409
    issued = created.json()["temporaryPassword"]
    person = browser()
    assert sign_in(person, draft["email"], issued).json()["mustChangePassword"]
    assert code(person.get("/api/v1/workspace")) == "PASSWORD_CHANGE_REQUIRED"
    assert code(person.post("/api/v1/programmes", json={"name": "x"})) == "PASSWORD_CHANGE_REQUIRED"
    assert not change(person, issued).json()["mustChangePassword"]
    assert person.get("/api/v1/workspace").status_code == 200


def test_issuing_a_temporary_password_ends_sessions_and_expires(browser, db_session):
    tutor, admin = signed_in(browser), signed_in(browser, ADMIN)
    path = "/api/v1/accounts/tutor-a/temporary-password"
    assert tutor.post(path).status_code == 403
    issued = admin.post(path).json()["temporaryPassword"]
    assert tutor.get(SESSION).status_code == 401
    assert sign_in(tutor).status_code == 401
    db_session.execute(
        update(User)
        .where(User.id == "tutor-a")
        .values(temporary_password_expires_at=datetime.now(UTC))
    )
    db_session.commit()
    assert code(sign_in(tutor, password=issued)) == "TEMPORARY_PASSWORD_EXPIRED"
    actions = db_session.execute(select(AuditEvent.actor, AuditEvent.action)).all()
    assert ("admin-a", "Issue temporary password") in actions
    assert issued not in str(actions)


def test_only_the_central_administrator_manages_administrators(browser):
    central = signed_in(browser, ADMIN)
    draft = {"name": "Second", "email": "second@example.test", "roles": ["admin"], "active": True}
    created = central.post("/api/v1/accounts", json=draft).json()
    second = signed_in(browser, draft["email"], created["temporaryPassword"])
    assert change(second, created["temporaryPassword"]).status_code == 200
    # A second administrator manages tutors, but no administrator account.
    tutor = {"name": "Tutor", "email": TUTOR, "roles": ["tutor"], "active": True}
    assert second.put("/api/v1/accounts/tutor-a", json=tutor).status_code == 200
    refused = [
        second.put("/api/v1/accounts/tutor-a", json={**tutor, "roles": ["tutor", "admin"]}),
        second.post("/api/v1/accounts", json={**draft, "email": "third@example.test"}),
        second.put("/api/v1/accounts/admin-a", json={**draft, "email": ADMIN, "active": False}),
        second.post("/api/v1/accounts/admin-a/temporary-password"),
        second.put(f"/api/v1/accounts/{created['id']}", json={**draft, "name": "Renamed"}),
    ]
    assert {code(r) for r in refused} == {"CENTRAL_ADMIN_REQUIRED"}
    own = {"name": "Central", "email": ADMIN, "roles": ["admin"], "active": True}
    for unsafe in ({"active": False}, {"roles": ["tutor"]}):
        response = central.put("/api/v1/accounts/admin-a", json={**own, **unsafe})
        assert code(response) == "CENTRAL_ADMIN_PROTECTED"
    assert central.put("/api/v1/accounts/admin-a", json=own).status_code == 200
    assert code(central.post("/api/v1/accounts/admin-a/temporary-password")) == "OWN_PASSWORD"
    assert (
        central.put(f"/api/v1/accounts/{created['id']}", json={**draft, "active": False})
    ).status_code == 200
    assert second.get("/api/v1/workspace").status_code == 401


def test_the_server_command_creates_one_central_administrator_and_resets_it(db_session):
    seed_demo(db_session)
    save = lambda **values: save_central_admin(  # noqa: E731
        db_session, **{"email": ADMIN, "name": None, "password": PASSWORD, **values}
    )
    with pytest.raises(ApiError, match="no central administrator"):
        save(reset=True)
    with pytest.raises(ApiError, match="--name"):
        save(email="new@example.test")
    with pytest.raises(ApiError, match="at least 15"):
        save(password="short")
    save()
    admin = db_session.get(User, "admin-a")
    first = admin.password_hash
    assert admin.is_central_admin and admin.is_admin and admin.active
    with pytest.raises(ApiError, match="--reset-password"):
        save()
    with pytest.raises(ApiError, match="Another account"):
        save(email="new@example.test", name="New", reset=True)
    save(password=OTHER, reset=True)
    assert admin.password_hash != first
