"""Render academic PDFs without invoking any PDF text extractor."""

import json
import sys
from contextlib import closing

from app.assessments.shared.pdf_pages import MAX_DOCUMENT_PAGES
from app.assessments.shared.pdf_preparation import encode_page, read_pdf, render_png


def prepare_images(contents: bytes) -> list[dict]:
    from pypdfium2 import PdfDocument

    result = []
    with PdfDocument(contents) as document:
        if not 1 <= len(document) <= MAX_DOCUMENT_PAGES:
            raise ValueError("Academic image pilot supports at most twelve pages per document.")
        for index in range(len(document)):
            with closing(document[index]) as page:
                _, height = page.get_size()
                record = encode_page("", render_png(page, longest_edge=1535))
                # Overlapping halves are read only when the full-page reply is unclear.
                record["top"] = encode_page(
                    "", render_png(page, (0, height * 0.40, 0, 0), longest_edge=1535)
                )["png"]
                record["bottom"] = encode_page(
                    "", render_png(page, (0, 0, 0, height * 0.40), longest_edge=1535)
                )["png"]
                result.append(record)
    return result


if __name__ == "__main__":
    try:
        print(json.dumps(prepare_images(read_pdf())))
    except Exception:
        sys.exit(1)
