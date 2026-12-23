"""Writes another-object.json: all the ways a save can speak of the ONE object a field holds, and what each must store.

    python3 conformance/client/another-object.py

The rules are written here again, apart from the backends, so that the table says when one of them differs. What is stored
is written as id/name/city/code/credit: `code` is read-only (the stored one is c1, its class says new; the one of another
object comes with it when only one id says which it is) and
`credit`, only in the restricted ones, is for the role `boss` alone (hush, and none). Each request is sent by somebody
without the role and by somebody with it, and says x for both fields where it says all of the object.

When an object is sent with one id inside and another beside it (`value-id`), the one beside it wins, if it was changed."""

import json
import pathlib

FIELDS = {f + ("Kept" if r else ""): (f, r) for f in ("value", "chosen", "record") for r in (False, True)}
ABSENT = "(absent)"
STORED = {"id": "1", "name": "Ana", "city": "Palma"}
NEW = {"id": "", "name": "", "city": ""}


def objects(forged):
    yield ABSENT
    yield None
    yield ""  # the same as null
    yield "2"  # no object: as if it had not come
    yield []
    for rest in ({}, {"name": "Bo"}, {"name": "Bo", "city": "Inca", **forged}):
        yield rest
        for id in (None, "", "0", "1", "2"):
            yield {"id": id, **rest}


def besides(drawn, forged):
    yield {}
    yield drawn
    yield {**drawn, "name": "Eve"}
    yield {**drawn, "id": ""}
    yield {**drawn, "id": "2"}
    yield {**drawn, "id": "2", "name": "Eve"}
    yield {**drawn, "id": "2", "name": "Eve", "city": "Soller", **forged}


def stored(kind, restricted, boss, mode, object, beside):
    kept = restricted and not boss  # there is something this caller can't see
    own = {"credit"} if restricted and boss else set()  # one more field of this caller's
    held = {"edit": STORED, "edit no id": {**STORED, "id": ""}}.get(mode)
    if object == "":
        object = None
    elif object in ("2", []):
        object = ABSENT
    creating = held is None  # one that is not there yet is a new one, in an existing record too
    before = {**(held or NEW), "code": "new" if creating else "c1", "credit": "none" if creating else "hush"}
    fresh = {**NEW, "code": "new", "credit": "none"}
    code = {**(object if isinstance(object, dict) else {}), **beside}.get("code", "new")

    def theirs(values):
        return {k: v for k, v in values.items() if k in {"id", "name", "city"} | own}

    def write(one):
        return "/".join(one[k] for k in ("id", "name", "city", "code", *(["credit"] if restricted else [])))

    changed = {k: v for k, v in theirs(beside).items() if v != before[k] and not (k == "id" and not v)}
    sent = theirs(object) if isinstance(object, dict) else {}
    says = {**sent, **changed}
    now = before["id"]
    if object is None and not changed or (object == ABSENT and not beside):
        return "none" if creating or object is None else write(before)
    typed, inside = changed.get("id", ""), "" if sent.get("id") in (None, "0") else sent.get("id", "")
    if typed and typed != (inside or now) and (inside or held):  # only its id was changed, in its own field
        if kind != "value" or (kept and held):  # where nothing is there, nothing is kept from anybody
            return "refused"
        if object is not None:
            return write({**before, **says, "id": typed})
    id = typed or inside
    says.pop("id", None)
    if creating or id in ("", now):
        whole = {**before, **says, "id": id or now, **({"code": code} if creating and id else {})}
        return "none" if creating and not (whole["id"] or whole["name"] or whole["city"]) else write(whole)
    if kept or (kind == "value" and not {"name", "city"} | own <= says.keys()):
        return "refused"
    return write({**fresh, **says, "id": id, "code": code})


rows = [
    [field, mode, object, beside, *(stored(kind, restricted, boss, mode, object, beside) for boss in (False, True))]
    for field, (kind, restricted) in FIELDS.items() for mode in ("edit", "edit no id", "edit none", "create")
    for forged in [{"code": "x", **({"credit": "x"} if restricted else {})}]
    for object in objects(forged) for beside in besides({"edit": STORED, "edit no id": {**STORED, "id": ""}}.get(mode, NEW), forged)
]
about = "What a save stores of the one object a field holds: [field, create or edit (none: the record has no object there; no id: it has one without id), the object, the fields of its form beside it, what is stored for somebody without the role, and with it]. Written by another-object.py."
path = pathlib.Path(__file__).with_suffix(".json")
path.write_text("{\n" + f'"about": {json.dumps(about)},\n"cases": [\n' + ",\n".join(json.dumps(r) for r in rows) + "\n]}\n")
print(len(rows), "cases, each for two callers")
