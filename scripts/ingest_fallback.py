#!/usr/bin/env python3
"""Fallback document extraction for the ingestion pipeline.

Primary extraction runs in-process via @xberg-io/xberg (107 formats). This
script is the resilience net for the formats where dedicated Python tools are
stronger or when the native module is unavailable:

  pdf  -> pypdfium2        (PDF text layer)
  pptx -> python-pptx      (slides, tables, speaker notes)
  url  -> trafilatura      (web article extraction)

Input:  base64-encoded file bytes on stdin (pdf/pptx) or the URL as argv[2]
Output: one JSON object on stdout: {"text": str, "warning": str}
Exit:   0 on success (even with empty text), 2 on hard failure (message on stderr)
"""
import sys
import base64
import json


def read_bytes() -> bytes:
    return base64.b64decode(sys.stdin.buffer.read())


def extract_pdf(data: bytes) -> dict:
    import pypdfium2 as pdfium  # type: ignore

    pdf = pdfium.PdfDocument(data)
    pages = []
    try:
        for i in range(len(pdf)):
            page = pdf[i]
            try:
                textpage = page.get_textpage()
                try:
                    pages.append(textpage.get_text_bounded() or "")
                finally:
                    textpage.close()
            finally:
                page.close()
    finally:
        pdf.close()
    return {"text": "\n\n".join(pages).strip(), "warning": ""}


def extract_pptx(data: bytes) -> dict:
    from pptx import Presentation  # type: ignore
    import io

    prs = Presentation(io.BytesIO(data))
    slides = []
    for i, slide in enumerate(prs.slides, 1):
        parts = [f"[Slide {i}]"]
        for shape in slide.shapes:
            if shape.has_text_frame:
                t = shape.text_frame.text.strip()
                if t:
                    parts.append(t)
            try:
                if shape.has_table:
                    for row in shape.table.rows:
                        parts.append(" | ".join(c.text.strip() for c in row.cells))
            except (AttributeError, ValueError):
                pass
        try:
            if slide.has_notes_slide and slide.notes_slide.notes_text_frame is not None:
                notes = slide.notes_slide.notes_text_frame.text.strip()
                if notes:
                    parts.append(f"(notes: {notes})")
        except (AttributeError, ValueError):
            pass
        slides.append("\n".join(parts))
    return {"text": "\n\n".join(slides).strip(), "warning": ""}


def extract_url(url: str) -> dict:
    import trafilatura  # type: ignore

    html = trafilatura.fetch_url(url)
    if not html:
        return {"text": "", "warning": "trafilatura could not download the page"}
    text = trafilatura.extract(html, include_tables=True, include_comments=False)
    return {"text": text or "", "warning": "" if text else "trafilatura found no article content"}


def main() -> int:
    mode = sys.argv[1] if len(sys.argv) > 1 else ""
    try:
        if mode == "pdf":
            out = extract_pdf(read_bytes())
        elif mode == "pptx":
            out = extract_pptx(read_bytes())
        elif mode == "url":
            out = extract_url(sys.argv[2] if len(sys.argv) > 2 else "")
        else:
            print("unknown mode", file=sys.stderr)
            return 2
        print(json.dumps(out))
        return 0
    except Exception as exc:  # noqa: BLE001 - reported to the Node caller
        print(str(exc), file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
