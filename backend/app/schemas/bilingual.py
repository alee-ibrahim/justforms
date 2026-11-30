"""The two parts of a form text (docs/DESIGN.md section 16).

Every translatable text ``x`` of a form (``label``, ``title``, ``description``, an option's
``label`` ...) has an optional Dhivehi twin ``xDv``. The primary part is usually English, the
twin is Dhivehi, and either may be empty. Shown together, the two parts sit in one row, English
at the left and Dhivehi at the right, and stack (English on top) when there isn't room.

This module names those texts, joins the parts for plain-text slots (spreadsheet headers,
email subjects, chart labels: ``"English / Dhivehi"``) and splits a text that still mixes both
scripts in one string (``"Name / ނަން"``) into its parts (stored forms on upgrade, imports and
AI output). The frontend twin is ``frontend/src/schema/texts.ts``; both run
``spec/bilingual/split.json``.
"""

from __future__ import annotations

import copy
import re
import unicodedata
from typing import Any

from app.schemas.direction import THAANA_END, THAANA_START, bilingual_parts, has_thaana

DV = "Dv"

# Translatable texts per object, by JSON key. The Dhivehi part is ``key + "Dv"``.
ELEMENT_TEXTS = (
    "label",
    "title",
    "description",
    "placeholder",
    "patternMessage",
    "attestation",
    "text",
    "addLabel",
    "otherLabel",
    "otherHelp",
    "otherPlaceholder",
)
PAGE_TEXTS = ("title", "description")
SETTINGS_TEXTS = (
    "title",
    "description",
    "submitLabel",
    "nextLabel",
    "backLabel",
    "successMessage",
)
OPTION_TEXTS = ("label",)

SEPARATOR = " / "


def dv_key(key: str) -> str:
    return key + DV


def joined(primary: Any, dv: Any, sep: str = SEPARATOR) -> str:
    """Both parts as one plain string ("Full name / ފުރިހަމަ ނަން"), for slots that can't show
    two blocks (spreadsheet headers and cells, subjects, chart labels). Either part alone when
    the other is empty."""
    a = primary.strip() if isinstance(primary, str) else ""
    b = dv.strip() if isinstance(dv, str) else ""
    if a and b:
        return f"{a}{sep}{b}"
    return a or b


def text_of(obj: Any, key: str, sep: str = SEPARATOR) -> str:
    """``obj[key]`` joined with its Dhivehi part; ``obj`` may be a dict (JSON keys) or a schema
    model (snake_case attributes)."""
    pair = pair_of(obj, key)
    return joined(pair.primary, pair.dv, sep)


class PairText(str):
    """A form text with its two parts, for server rendering (emails, the PDF). As a ``str`` it
    is both parts joined (``joined``), so plain-text slots (subjects, text emails) need nothing
    special; HTML and PDF renderers check ``is_pair`` and lay the parts out as one row (English
    left, Dhivehi right) or stacked."""

    primary: str
    dv: str

    def __new__(cls, primary: Any, dv: Any = None) -> PairText:
        obj = super().__new__(cls, joined(primary, dv))
        obj.primary = primary.strip() if isinstance(primary, str) else ""
        obj.dv = dv.strip() if isinstance(dv, str) else ""
        return obj

    @property
    def is_pair(self) -> bool:
        return bool(self.primary and self.dv)

    @property
    def lead(self) -> str:
        """The part the text's block takes its direction from: the primary part, else the
        Dhivehi one."""
        return self.primary or self.dv


def pair_of(obj: Any, key: str) -> PairText:
    """``obj``'s text ``key`` with its Dhivehi part (a dict with JSON keys or a schema model)."""
    if isinstance(obj, dict):
        return PairText(obj.get(key), obj.get(dv_key(key)))
    attr = "".join("_" + c.lower() if c.isupper() else c for c in key)
    return PairText(getattr(obj, attr, None), getattr(obj, attr + "_dv", None))


def lead_text(text: Any) -> str:
    """The text a block's direction comes from: a pair's lead part, else the text itself."""
    if isinstance(text, PairText):
        return text.lead
    return "" if text is None else str(text)


def split_pair(text: Any) -> tuple[str, str] | None:
    """``(english, dhivehi)`` for a text that is cleanly one English block and one Dhivehi
    block, either order: a one-line text ("Yes ޔާހެއް", "ނަން / Name", ``bilingual_parts``) or
    a multi-line text whose English lines all come before (or after) its Dhivehi lines.
    ``None`` otherwise (one script, a Dhivehi sentence with an English name in it, a line that
    mixes both scripts in a multi-line text, scripts that alternate). Twin of ``splitPair``
    (frontend/src/schema/texts.ts); vectors ``split`` in spec/bilingual/split.json."""
    if not isinstance(text, str) or not has_thaana(text):
        return None
    if _LINE_BREAK.search(text):
        return _split_lines(_LINE_BREAK.split(text))
    parts = bilingual_parts(text)
    if parts is None:
        return None
    return parts["ltr"], parts["rtl"]


_LINE_BREAK = re.compile(r"\r\n|\r|\n")


def _line_script(line: str) -> str | None:
    thaana = latin = False
    for ch in line:
        if THAANA_START <= ord(ch) <= THAANA_END:
            thaana = True
        elif unicodedata.category(ch)[0] == "L":
            latin = True
    if thaana and latin:
        return "mixed"
    return "thaana" if thaana else "latin" if latin else None


def _split_lines(lines: list[str]) -> tuple[str, str] | None:
    scripts = [_line_script(line) for line in lines]
    if "mixed" in scripts:
        return None
    strong = [(i, s) for i, s in enumerate(scripts) if s is not None]
    cut = [i for k, (i, s) in enumerate(strong) if k > 0 and s != strong[k - 1][1]]
    if len(cut) != 1:
        return None
    first = "\n".join(lines[: cut[0]]).strip()
    second = "\n".join(lines[cut[0] :]).strip()
    if strong[0][1] == "latin":
        return first, second
    return second, first


def _split_keys(obj: dict[str, Any], keys: tuple[str, ...]) -> bool:
    """Split each mixed text of ``obj`` in place when its Dhivehi part is empty."""
    changed = False
    for key in keys:
        if (obj.get(dv_key(key)) or "").strip():
            continue
        pair = split_pair(obj.get(key))
        if pair is None:
            continue
        obj[key], obj[dv_key(key)] = pair
        changed = True
    return changed


def _split_elements(elements: Any) -> bool:
    changed = False
    if not isinstance(elements, list):
        return False
    for el in elements:
        if not isinstance(el, dict):
            continue
        changed |= _split_keys(el, ELEMENT_TEXTS)
        options = el.get("options")
        if isinstance(options, list):
            for option in options:
                if isinstance(option, dict):
                    changed |= _split_keys(option, OPTION_TEXTS)
        changed |= _split_elements(el.get("elements"))
    return changed


def split_document(doc: dict[str, Any]) -> dict[str, Any]:
    """A copy of form document ``doc`` with every mixed one-line text moved into its two parts
    (``split_pair``); texts that aren't one clean English block and one Dhivehi block, and
    texts whose Dhivehi part is already set, stay as they are. Option values never change, so
    stored answers and logic keep working. Returns ``doc`` itself when nothing changes."""
    out = copy.deepcopy(doc)
    changed = False
    settings = out.get("settings")
    if isinstance(settings, dict):
        changed |= _split_keys(settings, SETTINGS_TEXTS)
    pages = out.get("pages")
    if isinstance(pages, list):
        for page in pages:
            if isinstance(page, dict):
                changed |= _split_keys(page, PAGE_TEXTS)
                changed |= _split_elements(page.get("elements"))
    return out if changed else doc
