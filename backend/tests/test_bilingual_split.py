"""The two parts of a form text (app/schemas/bilingual.py), shared with the frontend twin through
spec/bilingual/split.json, and the upgrade to schemaVersion 3 that splits stored texts."""

from __future__ import annotations

import copy
import json
from pathlib import Path
from typing import Any

import pytest

from app.schemas.bilingual import PairText, joined, pair_of, split_document, split_pair, text_of
from app.schemas.form import Form
from app.schemas.migrate import needs_upgrade, upgrade_form

VECTORS: dict[str, Any] = json.loads(
    (Path(__file__).resolve().parents[2] / "spec" / "bilingual" / "split.json").read_text(
        encoding="utf-8"
    )
)


@pytest.mark.parametrize("case", VECTORS["split"], ids=lambda c: repr(c["text"])[:30])
def test_split_vectors(case: dict[str, Any]) -> None:
    expect = case["expect"]
    got = split_pair(case["text"])
    assert got == ((expect["text"], expect["dv"]) if expect else None)


@pytest.mark.parametrize("case", VECTORS["migrate"], ids=lambda c: c["name"][:40])
def test_migrate_vectors(case: dict[str, Any]) -> None:
    before = copy.deepcopy(case["form"])
    assert needs_upgrade(case["form"])
    out = upgrade_form(case["form"])
    assert out == case["expect"]
    assert case["form"] == before  # input untouched
    assert not needs_upgrade(out)
    assert upgrade_form(out) is out
    # Both documents are valid forms; the v2 one is upgraded on validation.
    assert Form.model_validate(case["form"]).dump() == Form.model_validate(out).dump()


def test_split_keeps_an_existing_dhivehi_part() -> None:
    doc = {
        "schemaVersion": "3",
        "settings": {"title": "Form"},
        "pages": [
            {
                "id": "p1",
                "elements": [
                    {
                        "kind": "field",
                        "id": "a",
                        "type": "short_text",
                        "label": "Name ނަން",
                        "labelDv": "ފުރިހަމަ ނަން",
                    }
                ],
            }
        ],
    }
    assert split_document(doc) is doc


def test_option_values_never_change() -> None:
    form = VECTORS["migrate"][0]["form"]
    out = upgrade_form(form)
    before = [o["value"] for o in form["pages"][0]["elements"][0]["options"]]
    after = [o["value"] for o in out["pages"][0]["elements"][0]["options"]]
    assert before == after


def test_joined_and_pairs() -> None:
    assert joined("Yes", "ޔާހެއް") == "Yes / ޔާހެއް"
    assert joined("Yes", None) == "Yes"
    assert joined("", "ޔާހެއް") == "ޔާހެއް"
    assert text_of({"label": "Yes", "labelDv": "ޔާހެއް"}, "label") == "Yes / ޔާހެއް"
    pair = pair_of({"title": " Form ", "titleDv": "ފޯމު"}, "title")
    assert isinstance(pair, PairText) and pair.is_pair
    assert (pair.primary, pair.dv, pair.lead, str(pair)) == ("Form", "ފޯމު", "Form", "Form / ފޯމު")
    only = pair_of({"title": "", "titleDv": "ފޯމު"}, "title")
    assert not only.is_pair and only.lead == "ފޯމު"
