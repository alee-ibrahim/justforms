"""Inline markup in one-line form texts (docs/DESIGN.md section 16.6).

Labels, section and repeater titles, option labels, heading text, page titles, the form title
and the "Other" label (and their Dhivehi twins) may mark words ``**bold**`` or ``*italic*``. A
marker pair must hug non-space, non-star text on both sides; anything else stays literal, so a
typed required star ("Full name *") or a sum ("2 * 3") is never markup. No nesting, links or
escapes; underscores are literal. Multi-line texts (help text, paragraphs, the success message)
keep their own restricted Markdown and are not parsed here.

Twin of ``frontend/src/schema/markup.ts``; both run ``spec/markup/inline.json``.
"""

from __future__ import annotations

import re
from typing import Any, NamedTuple

# Bold first, so "**x**" is never read as italic "*" + "*x*" + "*".
INLINE = re.compile(r"\*\*([^\s*](?:[^*]*?[^\s*])?)\*\*|\*([^\s*](?:[^*]*?[^\s*])?)\*")


class Run(NamedTuple):
    text: str
    bold: bool = False
    italic: bool = False


def parse_inline(text: Any) -> list[Run]:
    """``text`` as runs of plain, bold and italic text (empty text: no runs)."""
    if not isinstance(text, str) or not text:
        return []
    out: list[Run] = []
    pos = 0
    for m in INLINE.finditer(text):
        if m.start() > pos:
            out.append(Run(text[pos : m.start()]))
        if m.group(1) is not None:
            out.append(Run(m.group(1), bold=True))
        else:
            out.append(Run(m.group(2), italic=True))
        pos = m.end()
    if pos < len(text):
        out.append(Run(text[pos:]))
    return out


def strip_inline(text: Any) -> str:
    """``text`` without its markup, for plain-text slots (exports, plain-text emails,
    subjects, chart labels)."""
    if not isinstance(text, str):
        return ""
    return INLINE.sub(lambda m: m.group(1) if m.group(1) is not None else m.group(2), text)


def has_inline(text: Any) -> bool:
    """True when ``text`` has at least one bold or italic run."""
    return isinstance(text, str) and INLINE.search(text) is not None
