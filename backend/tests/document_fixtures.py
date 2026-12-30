"""Synthetic PDF bytes and signed-in sessions; never real applicant documents or passwords."""

import io
from datetime import UTC, datetime, timedelta

from pypdf import PdfWriter

SITE = "https://testserver"
TOKENS = {
    user: "document-test-" + user + "-" + "x" * 40
    for user in ("tutor-a", "tutor-b", "admin-a", "former-tutor", "missing-user")
}
UPLOAD_PATH = "/api/v1/applications/APP-TEST-1/documents"


def make_pdf(pages=1, *, encrypted=False):
    writer = PdfWriter()
    for _ in range(pages):
        writer.add_blank_page(width=72, height=72)
    if encrypted:
        writer.encrypt("synthetic-password")
    stream = io.BytesIO()
    writer.write(stream)
    return stream.getvalue()


def sign_in_everyone(session):
    """Give each seeded account a session, without repeating slow password checks in every test."""
    from sqlalchemy import select

    from app.auth.sessions import session_digest
    from app.models import User, UserSession

    now = datetime.now(UTC)
    for user in session.scalars(select(User)):
        if user.id in TOKENS:
            session.merge(
                UserSession(
                    id=session_digest(TOKENS[user.id]),
                    user_id=user.id,
                    last_used_at=now,
                    expires_at=now + timedelta(hours=1),
                )
            )
    session.commit()


def auth(user="tutor-a"):
    return {"Cookie": "__Host-ucl-session=" + TOKENS[user], "Origin": SITE}


def workspace(client, user="tutor-a"):
    """Everything a tutor's screens can load, collected from each endpoint."""

    def get(path):
        response = client.get("/api/v1" + path, headers=auth(user))
        assert response.status_code == 200, response.text
        return response.json()

    programmes = get("/programmes")
    criteria = {p["id"]: get(f"/programmes/{p['id']}/criteria") for p in programmes}
    details = [
        get("/applications/" + row["id"])
        for p in programmes
        for row in get(f"/programmes/{p['id']}/applications")
    ]
    return {
        "programmes": programmes,
        "rubrics": [rubric for item in criteria.values() for rubric in item["rubrics"]],
        "activeRubricIds": {key: item["activeId"] for key, item in criteria.items()},
        "batches": [b for p in programmes for b in get(f"/programmes/{p['id']}/batches")],
        "applications": [item["application"] for item in details],
        "documents": [document for item in details for document in item["documents"]],
    }


def upload(client, data=None, *, kind="cv", filename="example.pdf", user="tutor-a", **kwargs):
    return client.post(
        UPLOAD_PATH,
        params={"documentType": kind, "filename": filename},
        content=make_pdf() if data is None else data,
        headers={**auth(user), "Content-Type": "application/pdf"},
        **kwargs,
    )
