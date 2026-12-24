"""Which crud record form is being drawn, so ``HiddenInView`` / ``HiddenInEditor`` /
``HiddenInCreate`` drop their fields from it (Java's FormFieldFilter.hiddenInView / hiddenInEditor)."""

from __future__ import annotations

from contextlib import contextmanager
from contextvars import ContextVar

from mateu_ui.uidl import HiddenInCreate, HiddenInEditor, HiddenInView, ReadOnly, Version

#: "view" | "edit" | "new" while a crud record form is mapped, "row-edit" | "row-new" while the form of a row of a list
#: is; None otherwise.
_mode: ContextVar[str | None] = ContextVar("mateu_crud_form_mode", default=None)


@contextmanager
def crud_form_mode(mode: str):
    token = _mode.set(mode)
    try:
        yield
    finally:
        _mode.reset(token)


def fixed(f, cls, new: bool, by_form: bool = True) -> bool:
    """Whether no form lets anybody write the field of a record, a row or an object inside one: a read-only one, one
    hidden with no condition, one the form of an existing object (or of a ``new`` one) doesn't have. The Version() stays
    the client's (the save compares it), and so does what the server generated for a new object. ``by_form`` False: not
    what HiddenInCreate() and HiddenInEditor() say."""
    from ..reflection import class_flag

    from mateu_ui.uidl.markers import EditableOnlyWhenCreating, GeneratedValue, Hidden

    if f.has(Version) or (new and f.has(GeneratedValue)):
        return False
    hidden = f.marker(Hidden)
    return (
        f.has(ReadOnly) or bool(class_flag(cls, "__mateu_read_only__", False))
        or (hidden is not None and not (hidden.value or "").strip())
        or (by_form and f.has(HiddenInCreate if new else HiddenInEditor))
        or (not new and (f.has(GeneratedValue) or f.has(EditableOnlyWhenCreating)))
    )


def without_hidden_inputs(element, state: dict, creating: bool) -> dict:
    """The submitted state minus what the form did not let the user write — a field it did not
    render (HiddenInCreate() on a create, HiddenInEditor() on an edit) or rendered read-only
    (ReadOnly() on the field or the record class) — so a crafted request cannot write it (Java's
    ClientWritableFields). The Version() field stays: the save compares it."""
    from ..naming import camel_case
    from ..reflection import view_fields

    # a technical id on a create: the store assigns it, the creation form has no input for it
    owned = [f for f in view_fields(element) if fixed(f, element, creating) or (creating and is_technical_id(f))]
    names = {camel_case(f.name) for f in owned} | {f.name for f in owned}
    if not names or not state:
        return state
    # a nested record also arrives flattened, as <field>-<key>
    return {k: v for k, v in state.items() if k.split("-", 1)[0] not in names}


def in_creation_form() -> bool:
    """Whether what is being drawn is the form of a new record, or of a new row."""
    return _mode.get() in ("new", "row-new")


def current_mode() -> str | None:
    """The crud record form being drawn ("view" | "edit" | "new"), None outside one."""
    return _mode.get()


def server_owned(f, creating: bool) -> bool:
    """Whether the server owns the field's value on this form (Java's PageFormBuilder.isReadOnly
    for these two markers): a ``GeneratedValue()`` always (read-only), an
    ``EditableOnlyWhenCreating()`` on anything but a creation form."""
    from mateu_ui.uidl.markers import EditableOnlyWhenCreating, GeneratedValue

    return f.has(GeneratedValue) or (not creating and f.has(EditableOnlyWhenCreating))


def record_id_field(record_type) -> str | None:
    """The field that identifies a record of ``record_type`` the way a listing resolves its rows'
    ids: the field named ``id``, else the first field (Java's ``CrudAdapterHelper.getIdField``:
    ``@PrimaryKey``, then ``id``, then the first field — Python has no primary-key marker)."""
    if record_type is None:
        return None
    from mateu_ui.core.reflection import view_fields

    try:
        fields = view_fields(record_type)
    except Exception:  # noqa: BLE001 - a type whose hints do not resolve names no key
        return None
    if any(f.name == "id" for f in fields):
        return "id"
    return fields[0].name if fields else None


def is_technical_id(f) -> bool:
    """Whether ``f`` is a crud entity's TECHNICAL id: the field named ``id`` when the entity does
    not let the user choose it — no ``EditableOnlyWhenCreating()`` (the user types it on the
    creation form) and no ``GeneratedValue()`` (the server fills it into the form). The store
    assigns it, so a creation form draws no input for it and a create never takes it from the
    client: typing an existing id overwrote that record (Java's ``TechnicalId``, .NET's
    ``TechnicalId``)."""
    from mateu_ui.uidl.markers import EditableOnlyWhenCreating, GeneratedValue

    return f.name == "id" and not f.has(EditableOnlyWhenCreating) and not f.has(GeneratedValue)


def editable_in_a_row(f) -> bool:
    """Whether a column of an ``@inline_editing`` listing may be an editor. A row edited in place
    is an EDIT of a stored record, so what an edit never takes from the client stays plain text:
    ``ReadOnly()``, ``EditableOnlyWhenCreating()`` (the cell accepted typing the update-row save
    then dropped — the edit was silently lost), the record's ``id``, ``GeneratedValue()`` and the
    optimistic-lock ``Version()`` (Java's ``ListingColumnBuilder.isEditableInARow``, .NET's
    ``EditableInARow``)."""
    from mateu_ui.uidl.markers import EditableOnlyWhenCreating, GeneratedValue, ReadOnly, Version

    return not (
        f.has(ReadOnly)
        or f.has(EditableOnlyWhenCreating)
        or f.has(GeneratedValue)
        or f.has(Version)
        or f.name == "id"
    )


def hidden_in_current_form(f) -> bool:
    """Whether the field has no place in the crud record form being drawn."""
    mode = _mode.get()
    if mode == "view":
        return f.has(HiddenInView)
    if mode in ("edit", "row-edit"):
        return f.has(HiddenInEditor)
    if mode == "row-new":
        return f.has(HiddenInCreate)
    if mode == "new":
        return f.has(HiddenInCreate) or is_technical_id(f)
    return False
