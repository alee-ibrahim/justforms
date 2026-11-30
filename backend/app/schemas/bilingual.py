"""The two parts of a form text (docs/DESIGN.md section 16).

Every translatable text ``x`` of a form (``label``, ``title``, ``description``, an option's
``label`` ...) has an optional Dhivehi twin ``xDv``. The primary part is usually English, the
twin is Dhivehi, and either may be empty. Shown together, the two parts sit in one row, English
at the left and Dhivehi at the right, and stack (English on top) when there isn't room.

This module names those texts, joins the parts for plain-text slots (spreadsheet headers,
email subjects, chart labels: ``"English / Dhivehi"``) and splits a text that still mixes both
scripts in one string (``"Name / ނަން"``) into its parts, and moves an all-Dhivehi text out of
the primary part into the Dhivehi one (stored forms on upgrade, imports and AI output;
``settle_pair``). The frontend twin is ``frontend/src/schema/texts.ts``; both run
``spec/bilingual/split.json``.
"""

from __future__ import annotations

import copy
import re
import unicodedata
from typing import Any

from app.schemas.direction import (
    THAANA_END,
    THAANA_START,
    bilingual_parts,
    has_thaana,
    text_direction,
)
from app.text.markup import strip_inline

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


def joined(primary: Any, dv: Any, sep: str = SEPARATOR, *, raw: bool = False) -> str:
    """Both parts as one plain string ("Full name / ފުރިހަމަ ނަން"), for slots that can't show
    two blocks (spreadsheet headers and cells, subjects, chart labels). Either part alone when
    the other is empty. Inline markup (``**bold**``, ``*italic*``, app/text/markup.py) is
    removed, as in the frontend's ``joinText``; ``raw`` keeps it (text compared or stored as
    typed: form diffs, the signed attestation)."""
    a = primary.strip() if isinstance(primary, str) else ""
    b = dv.strip() if isinstance(dv, str) else ""
    if not raw:
        a, b = strip_inline(a), strip_inline(b)
    if a and b:
        return f"{a}{sep}{b}"
    return a or b


def text_of(obj: Any, key: str, sep: str = SEPARATOR, *, raw: bool = False) -> str:
    """``obj[key]`` joined with its Dhivehi part (markup removed unless ``raw``); ``obj`` may be
    a dict (JSON keys) or a schema model (snake_case attributes)."""
    pair = pair_of(obj, key)
    return joined(pair.primary, pair.dv, sep, raw=raw)


class PairText(str):
    """A form text with its two parts, for server rendering (emails, the PDF). As a ``str`` it
    is both parts joined without inline markup (``joined``), so plain-text slots (subjects,
    text emails) need nothing special; HTML and PDF renderers check ``is_pair`` and lay the
    parts out as one row (English left, Dhivehi right) or stacked. ``primary`` and ``dv`` keep
    the markup as typed, so those renderers can show bold and italic runs
    (``parse_inline``)."""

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


def dhivehi_only(text: Any) -> bool:
    """True for a text that is all Dhivehi: it has Thaana and every line that has letters reads
    right to left by its dominant script (``text_direction``: more Thaana words than Latin
    ones). Digits, punctuation and a Latin name, code or acronym inside a Dhivehi sentence
    ("PPY ގެ ބައިވެރިން ކޮބާ؟") keep it Dhivehi; a line where Latin words win does not. These
    are exactly the texts that were already shown right to left in the Thaana face."""
    if not isinstance(text, str) or not has_thaana(text):
        return False
    return all(text_direction(line, "rtl") == "rtl" for line in _LINE_BREAK.split(text))


def settle_pair(text: Any) -> tuple[str, str] | None:
    """Where a text typed into the primary (English) part belongs, while its Dhivehi part is
    empty: ``(english, dhivehi)`` for a clean English block plus a Dhivehi block
    (``split_pair``), ``("", text)`` for an all-Dhivehi text (``dhivehi_only``), ``None`` when
    it stays where it is (English, or mixed text that is mostly English). Twin of
    ``settlePair`` (frontend/src/schema/text-parts.ts); vectors ``settle`` in
    spec/bilingual/split.json."""
    pair = split_pair(text)
    if pair is not None:
        return pair
    if dhivehi_only(text):
        return "", text.strip()
    return None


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


def _split_keys(obj: dict[str, Any], keys: tuple[str, ...], apply: bool) -> bool:
    """Settle each text of ``obj`` whose Dhivehi part is empty (``settle_pair``), in place
    when ``apply``; True when any text moves (or would move)."""
    changed = False
    for key in keys:
        if (obj.get(dv_key(key)) or "").strip():
            continue
        pair = settle_pair(obj.get(key))
        if pair is None:
            continue
        if not apply:
            return True
        obj[key], obj[dv_key(key)] = pair
        changed = True
    return changed


def _split_elements(elements: Any, apply: bool) -> bool:
    changed = False
    if not isinstance(elements, list):
        return False
    for el in elements:
        if not isinstance(el, dict):
            continue
        changed |= _split_keys(el, ELEMENT_TEXTS, apply)
        options = el.get("options")
        if isinstance(options, list):
            for option in options:
                if isinstance(option, dict):
                    changed |= _split_keys(option, OPTION_TEXTS, apply)
        changed |= _split_elements(el.get("elements"), apply)
        if changed and not apply:
            return True
    return changed


def _split_all(doc: dict[str, Any], apply: bool) -> bool:
    changed = False
    settings = doc.get("settings")
    if isinstance(settings, dict):
        changed |= _split_keys(settings, SETTINGS_TEXTS, apply)
    pages = doc.get("pages")
    if isinstance(pages, list):
        for page in pages:
            if isinstance(page, dict):
                changed |= _split_keys(page, PAGE_TEXTS, apply)
                changed |= _split_elements(page.get("elements"), apply)
            if changed and not apply:
                return True
    return changed


def needs_split(doc: Any) -> bool:
    """True when ``split_document`` would move a text of ``doc`` (doesn't change ``doc``)."""
    return isinstance(doc, dict) and _split_all(doc, apply=False)


def split_document(doc: dict[str, Any]) -> dict[str, Any]:
    """A copy of form document ``doc`` with every text whose Dhivehi part is empty settled
    (``settle_pair``): a mixed text that is cleanly one English block and one Dhivehi block
    moves into its two parts, an all-Dhivehi text moves whole into the Dhivehi part (the
    primary part is left empty); anything else, and texts whose Dhivehi part is already set,
    stay as they are. Option values never change, so stored answers and logic keep working.
    Returns ``doc`` itself when nothing changes."""
    if not needs_split(doc):
        return doc
    out = copy.deepcopy(doc)
    _split_all(out, apply=True)
    return out
