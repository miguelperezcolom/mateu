"""Writes another-object.json: all the ways a save can speak of the ONE object a field holds, and what each must store.

    python3 conformance/client/another-object.py

The rules are written here again, apart from the backends, so that the table says when one of them differs. What is stored
is written as id/name/city/code/credit: `code` is read-only for everybody (the stored one is c1, its class says new) and
`credit` is not for this user (hush, and none), only in the restricted ones."""

import json
import pathlib

FIELDS = {f + ("Kept" if r else ""): (f, r) for f in ("value", "chosen", "record") for r in (False, True)}
ABSENT = "(absent)"
STORED = {"id": "1", "name": "Ana", "city": "Palma"}
NEW = {"id": "", "name": "", "city": ""}


def objects():
    yield ABSENT
    yield None
    yield ""  # the same as null
    yield "2"  # no object: as if it had not come
    yield []
    for rest in ({}, {"name": "Bo"}, {"name": "Bo", "city": "Inca"}):
        yield rest
        for id in (None, "", "0", "1", "2"):
            yield {"id": id, **rest}


def besides(drawn):
    yield {}
    yield drawn
    yield {**drawn, "name": "Eve"}
    yield {**drawn, "id": ""}
    yield {**drawn, "id": "2"}
    yield {**drawn, "id": "2", "name": "Eve"}
    yield {**drawn, "id": "2", "name": "Eve", "city": "Soller"}


def stored(kind, restricted, mode, object, beside):
    held = {"edit": STORED, "edit no id": {**STORED, "id": ""}}.get(mode)
    if object == "":
        object = None
    elif object in ("2", []):
        object = ABSENT
    creating = held is None  # one that is not there yet is a new one, in an existing record too
    changed = {k: v for k, v in beside.items() if v != (held or NEW)[k] and not (k == "id" and not v)}
    sent = object if isinstance(object, dict) else {}
    says = {**sent, **changed}
    now = held["id"] if held else ""
    if object is None and not changed or (object == ABSENT and not beside):
        return "none" if creating or object is None else write(held, "c1", restricted and "hush")
    typed, inside = changed.get("id", ""), "" if sent.get("id") in (None, "0") else sent.get("id", "")
    own = inside or now
    if typed and typed != own and (own or held):  # only its id was changed, in its own field
        if kind != "value" or (restricted and held):  # where nothing is there, nothing is kept from anybody
            return "refused"
        if object is not None:
            return write({**(held or NEW), **says, "id": typed}, "new" if creating else "c1", restricted and "none")
    id = typed or inside
    says.pop("id", None)
    if creating or id in ("", now):
        whole = {**(held or NEW), **says, "id": id or now}
        if creating and not any(whole.values()):
            return "none"
        return write(whole, "new" if creating else "c1", restricted and ("none" if creating else "hush"))
    if restricted or (kind == "value" and not {"name", "city"} <= says.keys()):
        return "refused"
    return write({**NEW, **says, "id": id}, "new", False)


def write(one, code, credit):
    return "/".join([one["id"], one["name"], one["city"], code, *([credit] if credit else [])])


rows = [
    [field, mode, object, beside, stored(kind, restricted, mode, object, beside)]
    for field, (kind, restricted) in FIELDS.items() for mode in ("edit", "edit no id", "edit none", "create")
    for object in objects() for beside in besides({"edit": STORED, "edit no id": {**STORED, "id": ""}}.get(mode, NEW))
]
about = "What a save stores of the one object a field holds: [field, create or edit (none: the record has no object there; no id: it has one without id), the object, the fields of its form beside it, what is stored]. Written by another-object.py."
path = pathlib.Path(__file__).with_suffix(".json")
path.write_text("{\n" + f'"about": {json.dumps(about)},\n"cases": [\n' + ",\n".join(json.dumps(r) for r in rows) + "\n]}\n")
print(len(rows), "cases")
