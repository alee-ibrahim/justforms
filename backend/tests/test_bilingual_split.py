"""The two parts of a form text (app/schemas/bilingual.py), shared with the frontend twin through
spec/bilingual/split.json, the upgrade to schemaVersion 3 that settles stored texts and the data
migration that settles drafts saved by 0.9.0."""

from __future__ import annotations

import copy
import json
from pathlib import Path
from typing import Any

import pytest

from app.schemas.bilingual import (
    PairText,
    dhivehi_only,
    joined,
    needs_split,
    pair_of,
    settle_pair,
    split_document,
    split_pair,
    text_of,
)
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


@pytest.mark.parametrize("case", VECTORS["settle"], ids=lambda c: repr(c["text"])[:30])
def test_settle_vectors(case: dict[str, Any]) -> None:
    expect = case["expect"]
    got = settle_pair(case["text"])
    assert got == ((expect["text"], expect["dv"]) if expect else None)
    if expect is not None and expect["text"] == "":
        assert dhivehi_only(case["text"])


@pytest.mark.parametrize("case", VECTORS["settleSaved"], ids=lambda c: c["name"][:40])
def test_settle_saved_drafts(case: dict[str, Any]) -> None:
    before = copy.deepcopy(case["form"])
    # A v3 draft is never changed on read (it may be open in the builder) ...
    assert not needs_upgrade(case["form"])
    assert upgrade_form(case["form"]) is case["form"]
    # ... only by the data migration, once.
    assert needs_split(case["form"])
    out = split_document(case["form"])
    assert out == case["expect"]
    assert case["form"] == before
    assert not needs_split(out) and split_document(out) is out
    Form.model_validate(out)


def test_dhivehi_only_option_keeps_its_value() -> None:
    form = VECTORS["migrate"][1]["form"]
    out = upgrade_form(form)
    options = out["pages"][0]["elements"][0]["options"]
    assert [o["value"] for o in options] == ["yes", "no", "teams"]
    assert options[0] == {"value": "yes", "label": "", "labelDv": "އާނ"}
    # Shown, exported and named with its Dhivehi part.
    assert text_of(options[0], "label") == "އާނ"
    assert pair_of(options[0], "label").lead == "އާނ"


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


def test_publish_accepts_a_text_with_only_its_dhivehi_part() -> None:
    from app.schemas.rules import collect_publish_issues

    doc = VECTORS["migrate"][1]["expect"]
    form = Form.model_validate(doc)
    assert collect_publish_issues(form) == []
    blank = copy.deepcopy(doc)
    del blank["pages"][0]["elements"][0]["labelDv"]
    issues = collect_publish_issues(Form.model_validate(blank))
    assert [i.code for i in issues] == ["blank_text"]
