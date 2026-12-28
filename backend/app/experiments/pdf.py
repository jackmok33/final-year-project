"""Turn a synthetic case's text into a PDF with embedded text, like an exported document."""

from io import BytesIO
from textwrap import wrap

from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

LINE_WIDTH = 82
LINES_PER_PAGE = 44


def text_pdf(pages: list[list[str]]) -> bytes:
    """Render each page's paragraphs in one plain font; text must be ASCII."""
    writer = PdfWriter()
    for paragraphs in pages:
        lines = []
        for paragraph in paragraphs:
            lines.extend(wrap(paragraph, LINE_WIDTH) or [""])
        if len(lines) > LINES_PER_PAGE:
            raise ValueError("A synthetic page has too much text; move some to another page.")
        page = writer.add_blank_page(width=612, height=792)
        font = DictionaryObject(
            {
                NameObject("/Type"): NameObject("/Font"),
                NameObject("/Subtype"): NameObject("/Type1"),
                NameObject("/BaseFont"): NameObject("/Helvetica"),
            }
        )
        page[NameObject("/Resources")] = DictionaryObject(
            {NameObject("/Font"): DictionaryObject({NameObject("/F1"): font})}
        )
        operators = "".join(
            f"1 0 0 1 60 {730 - index * 16} Tm ({escape(line)}) Tj\n"
            for index, line in enumerate(lines)
        )
        stream = DecodedStreamObject()
        stream.set_data(f"BT /F1 12 Tf\n{operators}ET".encode("ascii"))
        page.replace_contents(stream)
    output = BytesIO()
    writer.write(output)
    return output.getvalue()


def escape(line: str) -> str:
    return line.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
