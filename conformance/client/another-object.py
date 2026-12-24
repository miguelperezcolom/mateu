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
        for id in (None, "", "0", "1", "01", "2"):  # a text: "01" is not "1"
            yield {"id": id, **rest}


def besides(drawn, forged):
    yield {}
    yield drawn
    yield {**drawn, "name": "Eve"}
    yield {**drawn, "id": ""}
    yield {**drawn, "id": "2"}
    yield {**drawn, "id": "01"}
    yield {**drawn, "id": "2", "name": "Eve"}
    yield {**drawn, "id": "2", "name": "Eve", "city": "Soller", **forged}


def acted(restricted, boss, object, beside):
    """What the action of a page is given: the page has the same object, nothing is refused, and what stands beside counts.
    A read-only field with no role comes with the page, so it is as it was sent."""
    own = {"credit"} if restricted and boss else set()
    before = {**STORED, "code": "c1", "credit": "hush"}
    seen = {"id", "name", "city", "code"} | own
    sent = object if isinstance(object, dict) else {}
    inside, typed = sent.get("id") or "", beside.get("id") or ""
    if inside not in ("", "0", "1") and typed in ("", "1"):  # the object is another: what stands beside is of the one before
        says = {**sent, **{k: v for k, v in beside.items() if v and v != before.get(k)}, "id": inside}
    else:
        says = {**sent, **beside}
    id = says.get("id", "1") or ""
    another = id not in ("", "0", "1")
    one = {**NEW, "code": "new", "credit": "none"} if another else before
    one = {**one, **{k: v for k, v in says.items() if k in seen}}
    if not another and restricted and not boss:
        one["id"] = "1"  # a blank takes no id away from what keeps something from this caller
    one["id"] = "" if one["id"] in (None, "0") else one["id"]
    return "/".join(one[k] for k in ("id", "name", "city", "code", *(["credit"] if restricted else [])))


def stored(kind, restricted, boss, mode, object, beside):
    if mode == "page":
        return acted(restricted, boss, object, beside)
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

    # where it is no record of its own, and nothing of it is kept from the caller, its id is cleared as any other field
    clears = kind == "value" and not kept and beside.get("id") == "" and before["id"] and object is not None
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
        whole = {**before, **says, "id": "" if clears and id in ("", now) else id or now, **({"code": code} if creating and id else {})}
        return "none" if creating and not (whole["id"] or whole["name"] or whole["city"]) else write(whole)
    if kept or (kind == "value" and not {"name", "city"} | own <= says.keys()):
        return "refused"
    return write({**fresh, **says, "id": id, "code": code})


rows = [
    [field, mode, object, beside, *(stored(kind, restricted, boss, mode, object, beside) for boss in (False, True))]
    for field, (kind, restricted) in FIELDS.items() for mode in ("edit", "edit no id", "edit none", "create", "page")
    for forged in [{"code": "x", **({"credit": "x"} if restricted else {})}]
    for object in objects(forged) for beside in besides({"edit": STORED, "page": STORED, "edit no id": {**STORED, "id": ""}}.get(mode, NEW), forged)
]
# One picked from a list by somebody who can't see the ids (nor `credit`): what they were offered says no id. It is the only
# one offered that says the same, whole; where two do, nothing is saved and no action runs. Where none does, nothing is saved
# either, but an action runs on the one there was: it may have been edited, and drawn again.
OFFERED = [{"id": id, "name": name, "city": city, "code": "c" + id, "credit": "of " + id}
           for id, name, city in (("1", "Ana", "Palma"), ("2", "Bea", "Inca"), ("3", "Leo", "Inca"), ("4", "Leo", "Inca"))]
SEEN = ("name", "city", "code")


def picked(there, sent, beside, saves):
    held = OFFERED[0] if there else {**NEW, "code": "new", "credit": "none"}
    if saves:
        changed = {k: v for k, v in beside.items() if v and v != held[k]}
    else:  # on a page, they are those of the object they come with, and what differs was typed; or all those of the one before
        left = all((v or "") == held[k] for k, v in beside.items())
        changed = {} if left else {k: v for k, v in beside.items() if (v or "") != sent.get(k, "")}

    def write(one):
        return "/".join(one[k] for k in ("id", "name", "city", "code", "credit")) if one["id"] or one["name"] or one["city"] else "none"

    said = {k: v for k, v in sent.items() if k in SEEN}
    if not there or not said or any(held[k] != v for k, v in said.items()):
        found = [one for one in OFFERED if said and all(one[k] == v for k, v in said.items())]
        if len(found) == 1:
            return write({**found[0], **changed})
        if said and there and (found or saves):
            return "refused"
        if not saves and sent.get("id") == "2":  # an id they can't see, made up: another, and nothing is known of it
            beside = {k: v for k, v in beside.items() if v != held[k]}
            held = {**NEW, "code": "new", "credit": "none"}
    if saves:  # its form can be emptied; and the read-only field of a new one is not theirs to say
        changed = {k: v for k, v in beside.items() if v != held[k]}
        said = {k: v for k, v in said.items() if there or k != "code"}
    else:
        changed = beside
    return write({**held, **said, **changed})  # the one there was; or, where there was none, a new one


picks = [
    [there, sent, beside, picked(there, sent, beside, True), picked(there, sent, beside, False)]
    for there in (True, False)
    for sent in (
        {}, *({k: one[k] for k in keys} for one in OFFERED[:3] for keys in (("name",), ("city",), ("name", "city"), SEEN)),
        {"name": "Eve", "city": "Palma", "code": "c1"}, {"name": "Cid", "city": "Soller", "code": "c7"},  # edited, and loaded
        {"name": "Zoe"}, {"name": "Bea", "city": "Palma"}, {"id": "1", "name": "Bea"}, {"id": "", "name": "Bea"},
        {"name": "Bea", "city": "Inca", "credit": "x"}, {"id": "2", "name": "Zoe"},
    )
    for beside in ({}, {k: (OFFERED[0] if there else NEW)[k] for k in ("name", "city")}, {"name": "Eve"},
                   {k: sent[k] for k in ("name", "city") if k in sent},  # as a form that was drawn with it
                   *({"name": sent["name"], "city": city} for city in ("Soller", "Palma", "") if "name" in sent and sent.get("id") != "2"))  # and its city typed
]
about = "What a save stores of the one object a field holds: [field, create or edit (none: the record has no object there; no id: it has one without id) or page (an action of a page that has the object), the object, the fields of its form beside it, what is stored for somebody without the role, and with it]. Written by another-object.py."
path = pathlib.Path(__file__).with_suffix(".json")
path.write_text("{\n" + f'"about": {json.dumps(about)},\n"cases": [\n' + ",\n".join(json.dumps(r) for r in rows) + "\n],\n"
                '"picks": [\n' + ",\n".join(json.dumps(p) for p in picks) + "\n]}\n")
print(len(rows), "cases, each for two callers, and", len(picks), "picks")
