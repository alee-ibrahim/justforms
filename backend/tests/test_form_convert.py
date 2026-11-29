"""Changing a question's type in the builder ("Turn into"): every converted draft in
``spec/convert/vectors.json`` (produced by the frontend's convert.ts, checked by vitest) must
validate as a Form, and old answers must still read as text after the change."""

from __future__ import annotations

import copy
import json
from pathlib import Path
from typing import Any

import pytest
from pydantic import TypeAdapter, ValidationError

from app.answers import answer_text
from app.schemas.form import FieldElement, Form

SPEC = Path(__file__).resolve().parents[2] / "spec" / "convert" / "vectors.json"
VECTORS: list[dict[str, Any]] = json.loads(SPEC.read_text(encoding="utf-8"))["vectors"]
FIELD = TypeAdapter(FieldElement)


@pytest.mark.parametrize("vector", VECTORS, ids=[v["name"] for v in VECTORS])
def test_converted_drafts_validate(vector: dict[str, Any]) -> None:
    Form.model_validate(vector["form"])
    after = Form.model_validate(vector["expect"]["form"])
    assert after.dump() == vector["expect"]["form"]


def test_swapping_only_the_type_is_rejected_when_rules_no_longer_fit() -> None:
    """Why the builder rewrites rules: a single choice question can't be counted, so a plain
    type swap of the first vector fails validation."""
    naive = copy.deepcopy(VECTORS[0]["form"])
    topics = naive["pages"][0]["elements"][0]
    topics["type"] = "single_choice"
    del topics["minSelected"], topics["maxSelected"]
    with pytest.raises(ValidationError, match="count_"):
        Form.model_validate(naive)


def test_selection_limits_only_exist_on_multi_choice() -> None:
    opts = [{"value": "a", "label": "A"}]
    base = {"kind": "field", "id": "q", "label": "Q", "options": opts}
    with pytest.raises(ValidationError):
        FIELD.validate_python({**base, "type": "single_choice", "maxSelected": 2})
    with pytest.raises(ValidationError):
        FIELD.validate_python({**base, "type": "multi_choice", "minSelected": 3, "maxSelected": 2})
    with pytest.raises(ValidationError):
        FIELD.validate_python({**base, "type": "multi_choice", "maxSelected": 0})


def test_old_answers_read_after_a_choice_type_change() -> None:
    opts = [{"value": "a", "label": "Apple"}, {"value": "b", "label": "Banana"}]
    single = FIELD.validate_python(
        {"kind": "field", "id": "q", "label": "Q", "type": "single_choice", "options": opts}
    )
    multi = FIELD.validate_python(
        {"kind": "field", "id": "q", "label": "Q", "type": "multi_choice", "options": opts}
    )
    # A list kept from when the question was multi choice, and the other way round.
    assert answer_text(single, ["a", "b"]) == "Apple, Banana"
    assert answer_text(multi, "b") == "Banana"
    assert answer_text(single, "a") == "Apple"
    assert answer_text(multi, ["a"]) == "Apple"
