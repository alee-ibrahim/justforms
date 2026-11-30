"""JustForms form schema, spec format ``schemaVersion: "3"`` (docs/DESIGN.md section 4).

These Pydantic models are the **canonical** definition of a form. Everything else derives
from them: ``spec/form-schema.v3.json`` is exported from here (``uv run python -m
app.schemas.export``), the frontend TS types and zod schemas are generated from that file,
and the database stores documents that validate against :class:`Form`.

JSON field names are camelCase (``visibleIf``, ``patternMessage``); Python attributes are
snake_case. Always dump with ``by_alias=True`` (the default here via ``serialize_by_alias``).

Form text is plain strings: there is no form language. Every translatable text ``x`` has an
optional Dhivehi twin ``xDv`` (``label`` / ``labelDv``, ``title`` / ``titleDv``, ...): the
primary part is usually English, the twin is Dhivehi, and either may be empty, so English-only
and Dhivehi-only forms keep working. When both are set they are shown as one row, English at
the left and Dhivehi at the right (stacked on narrow widths). Every piece of text still gets its
own direction from its content (dominant script: Thaana is right-to-left, Latin left-to-right,
see :mod:`app.schemas.direction`). Alignment is
an explicit, optional override (``align`` on elements and pages, ``settings.align`` as the
form default, ``settings.titleAlign`` for the form header). Older documents are upgraded on
read by :func:`app.schemas.migrate.upgrade_form`.

Structural rules (unique ids, nesting limits, logic references, forward-only
``goto``, dependency cycles) are enforced by :func:`app.schemas.rules.check_form`, which
runs as the :class:`Form` model validator.
"""

from __future__ import annotations

from enum import StrEnum
from typing import Annotated, Any, Literal, Self

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    JsonValue,
    RootModel,
    StringConstraints,
    model_validator,
)
from pydantic.alias_generators import to_camel

SCHEMA_VERSION: Literal["3"] = "3"

ID_PATTERN = r"^[a-z][a-z0-9_]{0,62}$"

ElementId = Annotated[str, StringConstraints(pattern=ID_PATTERN)]


class SchemaModel(BaseModel):
    """Base for every schema object: camelCase JSON, unknown keys rejected."""

    model_config = ConfigDict(
        extra="forbid",
        alias_generator=to_camel,
        validate_by_name=True,
        validate_by_alias=True,
        serialize_by_alias=True,
    )


Text = Annotated[str, StringConstraints(max_length=10_000)]
"""User-facing form text (usually the English part). Its direction comes from its content."""

TextDv = Annotated[str, StringConstraints(max_length=10_000)]
"""The Dhivehi part of a form text (``labelDv`` next to ``label``): shown right to left in the
Thaana face, at the right of (or below) the primary part. Optional everywhere."""

Align = Literal["auto", "left", "center", "right", "justify"]
"""Text alignment. ``auto`` follows the text's own direction (start edge); ``justify`` justifies
wrapped paragraph lines, the last line (and single-line texts) at the start edge."""

TextSize = Literal["sm", "md", "lg", "xl"]
"""Size of an element's main text (a question's label, a section or repeater title, a heading's
or paragraph's text): small, normal, large, extra large, a step of the form's own type scale
(x0.875, x1, x1.25, x1.5), never a pixel size, so the theme's text size and the Thaana 1.3x
still apply. ``settings.textSize`` is the form default; unset is ``md``. Bold and italic are
inline markup in the text itself (``**bold**``, ``*italic*``, :mod:`app.text.markup`)."""

FormSize = Literal["sm", "md", "lg"]
"""Size of the whole filled-in form (``settings.size``): small, medium (unset) or large. One
multiplier on the form root scales every text (Latin and Thaana alike), the help text, the
answer boxes and choice cards, paddings and the space between questions, so the form keeps
its proportions (touch targets never drop below 44px). Element ``textSize`` steps still apply
on top. PDFs and emails ignore it."""


# --------------------------------------------------------------------------------------
# Conditions (section 5.1)
# --------------------------------------------------------------------------------------


class Op(StrEnum):
    EQ = "eq"
    NEQ = "neq"
    GT = "gt"
    GTE = "gte"
    LT = "lt"
    LTE = "lte"
    IN = "in"
    NOT_IN = "not_in"
    CONTAINS = "contains"
    NOT_CONTAINS = "not_contains"
    EMPTY = "empty"
    NOT_EMPTY = "not_empty"
    COUNT_EQ = "count_eq"
    COUNT_GTE = "count_gte"
    COUNT_LTE = "count_lte"


UNARY_OPS = frozenset({Op.EMPTY, Op.NOT_EMPTY})
LIST_OPS = frozenset({Op.IN, Op.NOT_IN})
COUNT_OPS = frozenset({Op.COUNT_EQ, Op.COUNT_GTE, Op.COUNT_LTE})
# Ops allowed when a condition references a repeater (its value is the list of rows).
REPEATER_OPS = UNARY_OPS | COUNT_OPS


class FieldCondition(SchemaModel):
    """Leaf condition: compare one value-producing field with ``value``."""

    field: ElementId
    op: Op
    value: JsonValue = None

    @model_validator(mode="after")
    def _value_matches_op(self) -> Self:
        given = "value" in self.model_fields_set
        if self.op in UNARY_OPS:
            if given:
                raise ValueError(f"op '{self.op}' takes no value")
        elif not given:
            raise ValueError(f"op '{self.op}' requires a value")
        elif self.op in LIST_OPS:
            if not isinstance(self.value, list):
                raise ValueError(f"op '{self.op}' requires an array value")
        elif self.op in COUNT_OPS and (
            isinstance(self.value, bool) or not isinstance(self.value, int) or self.value < 0
        ):
            raise ValueError(f"op '{self.op}' requires a non-negative integer value")
        return self


class AllCondition(SchemaModel):
    """AND. An empty list is true."""

    all_: list[Condition] = Field(alias="all")


class AnyCondition(SchemaModel):
    """OR. An empty list is false."""

    any_: list[Condition] = Field(alias="any")


class NotCondition(SchemaModel):
    not_: Condition = Field(alias="not")


class Condition(RootModel[AllCondition | AnyCondition | NotCondition | FieldCondition]):
    root: AllCondition | AnyCondition | NotCondition | FieldCondition


# --------------------------------------------------------------------------------------
# Elements (section 4.2 / 4.3)
# --------------------------------------------------------------------------------------


class Option(SchemaModel):
    value: Annotated[str, StringConstraints(min_length=1, max_length=200)]
    label: Text
    label_dv: TextDv | None = None


class ElementBase(SchemaModel):
    id: ElementId
    visible_if: Condition | None = None
    # Alignment of the element's text; unset follows ``settings.align``.
    align: Align | None = None
    # Size of the element's main text; unset follows ``settings.textSize``. Ignored by
    # dividers and images.
    text_size: TextSize | None = None


class FieldBase(ElementBase):
    kind: Literal["field"]
    label: Text
    label_dv: TextDv | None = None
    description: Text | None = None
    description_dv: TextDv | None = None
    placeholder: Text | None = None
    placeholder_dv: TextDv | None = None
    required: bool = False
    required_if: Condition | None = None
    prefill_param: Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_.-]{1,64}$")] | None = (
        None
    )
    sensitive: bool = False
    width: Literal["full", "half"] = "full"


class ShortTextField(FieldBase):
    type: Literal["short_text"]
    max_length: Annotated[int, Field(ge=1, le=10_000)] | None = None
    pattern: Annotated[str, StringConstraints(max_length=500)] | None = None
    pattern_message: Text | None = None
    pattern_message_dv: TextDv | None = None
    # "ID number" question: a preset from app/schemas/id_presets.json (its pattern, message,
    # length and normalising replace the fields above), or "custom" (the fields above apply).
    id_preset: Annotated[str, StringConstraints(pattern=ID_PATTERN)] | None = None

    @model_validator(mode="after")
    def _known_preset(self) -> Self:
        from app.schemas.id_presets import known

        if self.id_preset is not None and not known(self.id_preset):
            raise ValueError(f"question '{self.id}': unknown idPreset '{self.id_preset}'")
        return self


class LongTextField(FieldBase):
    type: Literal["long_text"]
    max_length: Annotated[int, Field(ge=1, le=100_000)] | None = None
    rows: Annotated[int, Field(ge=2, le=30)] | None = None


class EmailField(FieldBase):
    type: Literal["email"]


class PhoneField(FieldBase):
    type: Literal["phone"]
    default_country: Annotated[str, StringConstraints(pattern=r"^[A-Z]{2}$")] | None = None


class NumberField(FieldBase):
    type: Literal["number"]
    min: float | None = None
    max: float | None = None
    step: Annotated[float, Field(gt=0)] | None = None
    integer: bool = False

    @model_validator(mode="after")
    def _range(self) -> Self:
        if self.min is not None and self.max is not None and self.min > self.max:
            raise ValueError(f"field '{self.id}': min must not exceed max")
        return self


DateBound = Annotated[str, StringConstraints(pattern=r"^(\d{4}-\d{2}-\d{2}|today([+-]\d{1,4})?)$")]


class DateField(FieldBase):
    type: Literal["date"]
    min_date: DateBound | None = None
    max_date: DateBound | None = None


class TimeField(FieldBase):
    type: Literal["time"]


class ChoiceFieldBase(FieldBase):
    options: Annotated[list[Option], Field(min_length=1, max_length=1000)]
    # The "Other" choice (``allowOther``): its own label (English "Other" when both parts are
    # empty), a help line shown under it once it is chosen ("Please specify"), and the
    # placeholder of its answer box (English "Type your answer" when empty).
    other_label: Text | None = None
    other_label_dv: TextDv | None = None
    other_help: Text | None = None
    other_help_dv: TextDv | None = None
    other_placeholder: Text | None = None
    other_placeholder_dv: TextDv | None = None

    @model_validator(mode="after")
    def _unique_option_values(self) -> Self:
        values = [o.value for o in self.options]
        if len(values) != len(set(values)):
            raise ValueError(f"field '{self.id}': option values must be unique")
        return self


class SingleChoiceField(ChoiceFieldBase):
    type: Literal["single_choice"]
    display: Literal["radio", "dropdown"] = "radio"
    allow_other: bool = False


class MultiChoiceField(ChoiceFieldBase):
    type: Literal["multi_choice"]
    min_selected: Annotated[int, Field(ge=0)] | None = None
    max_selected: Annotated[int, Field(ge=1)] | None = None
    allow_other: bool = False

    @model_validator(mode="after")
    def _selection_range(self) -> Self:
        lo, hi = self.min_selected, self.max_selected
        if lo is not None and hi is not None and lo > hi:
            raise ValueError(f"field '{self.id}': minSelected must not exceed maxSelected")
        return self


class YesNoField(FieldBase):
    type: Literal["yes_no"]


class RatingField(FieldBase):
    type: Literal["rating"]
    max: Annotated[int, Field(ge=3, le=10)] = 5


class FileField(FieldBase):
    type: Literal["file"]
    accept: list[Annotated[str, StringConstraints(min_length=1, max_length=200)]] = Field(
        default_factory=list
    )
    max_files: Annotated[int, Field(ge=1, le=50)] = 1
    max_size_mb: Annotated[int, Field(ge=1, le=10_000)] | None = None


class SignatureField(FieldBase):
    type: Literal["signature"]
    attestation: Text | None = None
    attestation_dv: TextDv | None = None


class HiddenField(FieldBase):
    type: Literal["hidden"]


FieldElement = Annotated[
    ShortTextField
    | LongTextField
    | EmailField
    | PhoneField
    | NumberField
    | DateField
    | TimeField
    | SingleChoiceField
    | MultiChoiceField
    | YesNoField
    | RatingField
    | FileField
    | SignatureField
    | HiddenField,
    Field(discriminator="type"),
]

FIELD_TYPES: tuple[str, ...] = (
    "short_text",
    "long_text",
    "email",
    "phone",
    "number",
    "date",
    "time",
    "single_choice",
    "multi_choice",
    "yes_no",
    "rating",
    "file",
    "signature",
    "hidden",
)


class ContentElement(ElementBase):
    kind: Literal["content"]
    content_type: Literal["heading", "paragraph", "divider", "image"]
    text: Text | None = None
    text_dv: TextDv | None = None
    image_file_id: Annotated[str, StringConstraints(max_length=100)] | None = None

    @model_validator(mode="after")
    def _text_for_type(self) -> Self:
        if self.content_type in ("heading", "paragraph") and self.text is None and not self.text_dv:
            raise ValueError(f"content '{self.id}': {self.content_type} requires text")
        return self


class SectionElement(ElementBase):
    kind: Literal["section"]
    title: Text | None = None
    title_dv: TextDv | None = None
    description: Text | None = None
    description_dv: TextDv | None = None
    elements: list[Element] = Field(default_factory=list)


class RepeaterElement(ElementBase):
    kind: Literal["repeater"]
    label: Text
    label_dv: TextDv | None = None
    description: Text | None = None
    description_dv: TextDv | None = None
    min_rows: Annotated[int, Field(ge=0, le=1000)] = 0
    max_rows: Annotated[int, Field(ge=1, le=1000)] | None = None
    add_label: Text | None = None
    add_label_dv: TextDv | None = None
    elements: list[Element] = Field(default_factory=list)

    @model_validator(mode="after")
    def _rows(self) -> Self:
        if self.max_rows is not None and self.min_rows > self.max_rows:
            raise ValueError(f"repeater '{self.id}': minRows must not exceed maxRows")
        return self


Element = Annotated[
    FieldElement | ContentElement | SectionElement | RepeaterElement,
    Field(discriminator="kind"),
]


# --------------------------------------------------------------------------------------
# Pages, settings, form
# --------------------------------------------------------------------------------------


class NavigationRule(SchemaModel):
    """``{"if": Condition, "goto": PageId | "submit"}``. ``goto`` may only jump forward."""

    if_: Condition = Field(alias="if")
    goto: ElementId


class Page(SchemaModel):
    id: ElementId
    # Alignment of the page title and description; unset follows ``settings.align``.
    align: Align | None = None
    title: Text | None = None
    title_dv: TextDv | None = None
    description: Text | None = None
    description_dv: TextDv | None = None
    visible_if: Condition | None = None
    elements: list[Element] = Field(default_factory=list)
    next: list[NavigationRule] = Field(default_factory=list)


HexColor = Annotated[str, StringConstraints(pattern=r"^#[0-9a-fA-F]{6}$")]


class Theme(SchemaModel):
    accent: HexColor | None = None
    logo_file_id: Annotated[str, StringConstraints(max_length=100)] | None = None


class Settings(SchemaModel):
    title: Text
    title_dv: TextDv | None = None
    description: Text | None = None
    description_dv: TextDv | None = None
    # Default alignment of every form text; elements and pages may override it.
    align: Align = "auto"
    # Alignment of the form title and description; unset follows ``align``.
    title_align: Align | None = None
    # Default size of every element's main text; unset is ``md`` (normal).
    text_size: TextSize | None = None
    # Size of the whole filled-in form (text, controls, spacing); unset is ``md`` (medium).
    size: FormSize | None = None
    # Respondents may pick their own size (Small/Medium/Large) on the public form, remembered
    # on their device; unset is on, ``false`` hides the control and keeps ``size``.
    size_control: bool | None = None
    submit_label: Text | None = None
    submit_label_dv: TextDv | None = None
    # The wizard's Next and Back buttons; English "Next"/"Back" when both parts are empty.
    next_label: Text | None = None
    next_label_dv: TextDv | None = None
    back_label: Text | None = None
    back_label_dv: TextDv | None = None
    success_message: Text | None = None
    success_message_dv: TextDv | None = None
    theme: Theme = Field(default_factory=Theme)


class Form(SchemaModel):
    """A complete form document (draft or published version)."""

    model_config = ConfigDict(title="JustFormsForm")

    schema_version: Literal["3"] = SCHEMA_VERSION
    settings: Settings
    pages: Annotated[list[Page], Field(min_length=1, max_length=200)]

    @model_validator(mode="before")
    @classmethod
    def _upgrade(cls, data: Any) -> Any:
        from app.schemas.migrate import upgrade_form

        return upgrade_form(data) if isinstance(data, dict) else data

    @model_validator(mode="after")
    def _structure_and_logic(self) -> Self:
        from app.schemas.rules import check_form

        check_form(self)
        return self

    def dump(self) -> dict[str, Any]:
        """JSON-ready dict with camelCase keys and defaults omitted where unset."""
        return self.model_dump(mode="json", by_alias=True, exclude_unset=True)


for _model in (AllCondition, AnyCondition, NotCondition, SectionElement, RepeaterElement, Page):
    _model.model_rebuild()
Condition.model_rebuild()
