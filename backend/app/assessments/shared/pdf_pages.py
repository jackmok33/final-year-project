"""Prepare complete bounded text and page images for specialist evaluation."""

import io
import json
import sys
from contextlib import closing

from app.assessments.shared.pdf_preparation import encode_page, read_pdf, render_png

MAX_DOCUMENT_PAGES = 12
# A section may combine documents, such as a transcript and an application form.
MAX_SECTION_PAGES = 16
# Each page is extracted in its own model call, so the text bound applies per page.
MAX_PAGE_TEXT = 8000


def prepare_pages(contents: bytes) -> list[dict]:
    from pypdf import PdfReader
    from pypdfium2 import PdfDocument

    reader = PdfReader(io.BytesIO(contents), strict=True)
    if reader.is_encrypted or not 1 <= len(reader.pages) <= MAX_DOCUMENT_PAGES:
        raise ValueError("This pilot supports at most twelve pages per specialist.")
    result = []
    with PdfDocument(contents) as document:
        for index, source in enumerate(reader.pages):
            text = " ".join((source.extract_text(extraction_mode="layout") or "").split())
            with closing(document[index]) as page:
                result.append(encode_page(text[: MAX_PAGE_TEXT + 1], render_png(page)))
    return result


if __name__ == "__main__":
    try:
        print(json.dumps(prepare_pages(read_pdf())))
    except Exception:
        sys.exit(1)
