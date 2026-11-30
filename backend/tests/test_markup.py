"""Inline markup in one-line form texts (app/text/markup.py), shared with the frontend twin
through spec/markup/inline.json, and the plain-text slots that strip it."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from app.notifications.emails import inline_html
from app.pdf.render import WORD_JOINER, escape_fpdf_markdown, inline_markdown
from app.schemas.bilingual import PairText, joined, text_of
from app.text.markup import Run, has_inline, parse_inline, strip_inline

VECTORS: dict[str, Any] = json.loads(
    (Path(__file__).resolve().parents[2] / "spec" / "markup" / "inline.json").read_text(
        encoding="utf-8"
    )
)


@pytest.mark.parametrize("case", VECTORS["cases"], ids=lambda c: c["name"])
def test_inline_vectors(case: dict[str, Any]) -> None:
    expect = [Run(r["text"], bool(r.get("b")), bool(r.get("i"))) for r in case["runs"]]
    assert parse_inline(case["in"]) == expect
    assert strip_inline(case["in"]) == case["plain"]
    assert has_inline(case["in"]) == any(r.bold or r.italic for r in expect)


def test_pdf_inline_markdown() -> None:
    def every(_run: str) -> bool:
        return True

    wj = WORD_JOINER
    assert inline_markdown("Your **full** name", every) == ("Your **full** name", True)
    # No bold run: plain text, fpdf2 Markdown off (italic is printed upright).
    assert inline_markdown("Name *as on your ID*", every) == ("Name as on your ID", False)
    assert inline_markdown("**Declaration**", lambda _r: False) == ("Declaration", False)
    # Literal fpdf2 markers and links around a bold run never read as markup.
    assert inline_markdown("**a** b__c--d", every) == ("**a** b\\__c\\--d", True)
    assert inline_markdown("**a** [x](y)", every) == (f"**a** [x]{wj}(y)", True)
    assert inline_markdown("a***b**", every) == (f"a*{wj}**b**", True)
    assert inline_markdown("- **a**", every) == (f"{wj}- **a**", True)
    assert escape_fpdf_markdown("a\\b") == "a\\b"
    assert escape_fpdf_markdown("a\\\\b") == "a\\\\\\b"
    assert escape_fpdf_markdown("a\\**") == "a\\\\\\**"


def test_email_inline_html() -> None:
    assert str(inline_html("**A** & *b*")) == "<strong>A</strong> &amp; <em>b</em>"
    assert "<script>" not in str(inline_html("**<script>**"))
    # Thaana is never slanted.
    assert "<em>" not in str(inline_html("*ނަން*", "rtl"))
    assert "font-synthesis:none" in str(inline_html("**ނަން**", "rtl"))


def test_plain_slots_strip_markup() -> None:
    assert joined("**Full** name", "*ނަން*") == "Full name / ނަން"
    assert joined("**Full** name", "", raw=True) == "**Full** name"
    assert text_of({"label": "Your *ID*", "labelDv": ""}, "label") == "Your ID"
    pair = PairText("**Full** name", "ނަން")
    assert str(pair) == "Full name / ނަން"
    assert pair.primary == "**Full** name"
    assert pair.is_pair
