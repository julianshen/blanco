"""Extract per-page text from the spec PDFs and render pages as images.

Usage:
  uv run --with pypdf --with pymupdf python tools/spec/extract_pages.py text
  uv run --with pypdf --with pymupdf python tools/spec/extract_pages.py render <pdf-stem> <page> [<page>...]

`text` rewrites docs/source/text/<pdf-stem>.txt with a "===== PAGE n =====" marker per page.
`render` writes docs/design/<pdf-stem>-p<NN>.png for each requested page.
"""

import pathlib
import sys

import pymupdf
from pypdf import PdfReader

ROOT = pathlib.Path(__file__).resolve().parents[2]
SOURCE = ROOT / "docs" / "source"
TEXT = SOURCE / "text"
DESIGN = ROOT / "docs" / "design"


def extract_text() -> None:
    TEXT.mkdir(parents=True, exist_ok=True)
    for pdf in sorted(SOURCE.glob("*.pdf")):
        reader = PdfReader(str(pdf))
        pages = [
            f"===== PAGE {number} =====\n{page.extract_text() or ''}\n"
            for number, page in enumerate(reader.pages, start=1)
        ]
        (TEXT / f"{pdf.stem}.txt").write_text("\n".join(pages), encoding="utf-8")
        print(f"{pdf.name}: {len(pages)} pages")


def render(stem: str, pages: list[int]) -> None:
    DESIGN.mkdir(parents=True, exist_ok=True)
    document = pymupdf.open(str(SOURCE / f"{stem}.pdf"))
    for number in pages:
        target = DESIGN / f"{stem}-p{number:02d}.png"
        document[number - 1].get_pixmap(dpi=110).save(str(target))
        print(target.relative_to(ROOT))


def main() -> None:
    if len(sys.argv) >= 2 and sys.argv[1] == "text":
        extract_text()
    elif len(sys.argv) >= 4 and sys.argv[1] == "render":
        render(sys.argv[2], [int(value) for value in sys.argv[3:]])
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()
