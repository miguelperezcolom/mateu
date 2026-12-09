"""A text in several languages — ``Multilingual()`` — the Python mirror of Java's
``MultilingualFieldSyncTest``: the field carries its languages, a registered ``TextTranslator`` makes
it translatable, ``translate-<field>`` answers only the translations, ``Required()`` means the main
language, and a listing cell shows one text."""

import json
import sys
from pathlib import Path
from typing import Annotated

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuForbiddenException, MateuRegistry, RunActionRq, SyncHandler, multilingual, type_name  # noqa: E402
from mateu_ui.uidl import Listing, Message, Multilingual, Required, TextTranslator, UserFacingException, toolbar, ui  # noqa: E402


@ui("/multilingual")
class MultilingualForm:
    description: Annotated[dict[str, str], Multilingual(languages=("es", "en", "de")), Required()] = None
    slogan: Annotated[dict[str, str], Multilingual()] = None
    legal_name: Annotated[dict[str, str], Multilingual(languages=("es", "en"), translatable=False)] = None

    def __init__(self):
        self.description = {}
        self.slogan = {}
        self.legal_name = {}

    @toolbar
    def save(self):
        return Message("saved " + (self.description or {}).get("es", ""))


class Product:
    code: str = ""
    name: Annotated[dict[str, str], Multilingual()] = None

    def __init__(self, code="", name=None):
        self.code = code
        self.name = name or {}


@ui("/multilingual-products")
class MultilingualProducts(Listing[Product]):
    def search(self, request, http=None):
        return [Product("p1", {"es": "Mesa", "en": "Table"}), Product("p2", {"de": "Stuhl"})]


class PrefixTranslator(TextTranslator):
    """Puts the language in front of the text, refuses German and adds one nobody asked for."""

    def translate(self, text, source, targets):
        answer = {lang: f"{lang}:{text}" for lang in targets if lang != "de"}
        answer["fr"] = "fr:" + text
        return answer


MODULE = sys.modules[__name__]


@pytest.fixture(autouse=True)
def app_languages():
    multilingual.configure(multilingual.MultilingualSupport([], [], "ca, es ,ca"))
    yield
    multilingual.configure(None)


def with_translator(languages="ca, es ,ca"):
    multilingual.configure(multilingual.MultilingualSupport([PrefixTranslator()], [], languages))


def handler():
    return SyncHandler(MateuRegistry(MODULE))


def wire(inc) -> str:
    return json.dumps(inc.model_dump(by_alias=True, mode="json"), ensure_ascii=False)


def load():
    return json.loads(wire(handler().handle(RunActionRq.model_validate(
        {"route": "/multilingual", "serverSideType": type_name(MultilingualForm)}))))


def walk(node):
    if isinstance(node, dict):
        yield node
        for v in node.values():
            yield from walk(v)
    elif isinstance(node, list):
        for v in node:
            yield from walk(v)


def field(root, field_id):
    return next(o for o in walk(root) if o.get("type") == "FormField" and o.get("fieldId") == field_id)


def attributes(root, field_id):
    return {a["key"]: a["value"] for a in field(root, field_id).get("attributes") or []}


def translate(field_id, text, source, targets=None):
    return handler().handle(RunActionRq.model_validate({
        "route": "/multilingual",
        "serverSideType": type_name(MultilingualForm),
        "actionId": f"translate-{field_id}",
        "parameters": {"_text": text, "_from": source, "_targets": targets},
    }))


def translations(inc):
    return json.loads(wire(inc))["fragments"][0]["data"]["_translations"]


def test_the_field_carries_its_languages_and_no_translation_without_a_translator():
    root = load()
    description = field(root, "description")
    assert description["stereotype"] == "multilingual"
    assert description["dataType"] == "string"
    assert attributes(root, "description")["languages"] == "es,en,de"
    assert "translateActionId" not in attributes(root, "description")
    # undeclared: the app's languages, trimmed and without repeats
    assert attributes(root, "slogan")["languages"] == "ca,es"
    assert attributes(root, "legalName")["translatable"] == "false"
    # nothing configured at all: English
    multilingual.configure(None)
    assert attributes(load(), "slogan")["languages"] == "en"


def test_with_a_translator_an_editable_field_offers_translation():
    with_translator(languages="es")
    root = load()
    assert attributes(root, "description")["translateActionId"] == "translate-description"
    # a single language, or translatable=False: no translation
    assert "translateActionId" not in attributes(root, "slogan")
    assert "translateActionId" not in attributes(root, "legalName")
    advertised = [a["id"] for o in walk(root) if isinstance(o.get("actions"), list) for a in o["actions"]]
    assert "translate-description" in advertised


def test_translating_answers_only_the_translations_of_the_fields_languages():
    with_translator()
    assert translations(translate("description", "Hola", "es", ["en", "de"])) == {"en": "en:Hola"}
    assert translations(translate("description", "Hola", "es")) == {"en": "en:Hola"}
    assert translations(translate("description", "Hi", "en", "es, it")) == {"es": "es:Hi"}


def test_translation_is_refused_where_the_field_does_not_offer_it():
    with_translator()
    with pytest.raises(MateuForbiddenException):
        translate("legalName", "Hola", "es")
    with pytest.raises(UserFacingException, match="Unknown language: it"):
        translate("description", "Hola", "it")
    multilingual.configure(None)
    with pytest.raises(MateuForbiddenException):
        translate("description", "Hola", "es")


def test_required_means_a_text_in_the_main_language():
    assert "state['description'] != null && state['description']['es'] != null" in json.dumps(load())

    def save(texts):
        return handler().handle(RunActionRq.model_validate({
            "route": "/multilingual",
            "serverSideType": type_name(MultilingualForm),
            "actionId": "save",
            "componentState": {"description": texts},
        }))

    with pytest.raises(UserFacingException, match="Cannot be empty"):
        save({"en": "Hello", "es": " "})
    assert save({"es": "Hola"}).messages[0].text == "saved Hola"


def test_a_listing_cell_shows_one_text():
    inc = handler().handle(RunActionRq.model_validate({
        "route": "/multilingual-products",
        "serverSideType": type_name(MultilingualProducts),
        "actionId": "search",
        "componentState": {"page": 0, "size": 10},
    }))
    rows = wire(inc)
    # no UI language here: the first one written
    assert '"name": "Mesa"' in rows
    assert '"name": "Stuhl"' in rows


def test_the_preferred_text_follows_the_language_then_the_first_written():
    texts = {"es": "", "pt-BR": "Mesa", "en": "Table"}
    assert multilingual.preferred(texts, "en-GB") == "Table"
    assert multilingual.preferred(texts, "pt") == "Mesa"
    assert multilingual.preferred(texts, None) == "Mesa"
    assert multilingual.preferred({}, "en") == ""


def test_a_selected_row_reads_its_cell_text_back_as_the_main_language():
    """A listing cell carries ONE text of a multilingual value; a selected row bound back into the
    row type gets it as ``{language: text}``, never a bare string in a dict field."""
    from dataclasses import dataclass
    from typing import Annotated

    from mateu_ui.uidl.markers import Multilingual
    from mateu_ui.core import multilingual

    @dataclass
    class Row:
        id: str = ""
        description: Annotated[dict[str, str], Multilingual(languages=("es", "en"))] = None

    from mateu_ui.core.reflection import view_fields

    f = next(x for x in view_fields(Row) if x.name == "description")
    assert multilingual.from_cell(f, "Mesa", None) == {"es": "Mesa"}
    assert multilingual.from_cell(f, "Table", "en-GB") == {"en": "Table"}
    assert multilingual.from_cell(f, {"es": "Mesa"}, None) == {"es": "Mesa"}
