"""A slot a definition leaves empty still travels, as an empty ``Div`` (Java's
``Children.orEmptySlot``): an empty tab keeps its panel, a split layout both its panes, an accordion
panel its body. Found by the conformance matrix's backend contract diff (the Python port dropped
them)."""

import json

from mateu_ui.core.mapper import ReflectionMapper
from mateu_ui.core.yaml_preview import build_node


def wire(node: dict) -> dict:
    return json.loads(ReflectionMapper().map_component(build_node(node)).model_dump_json(by_alias=True))


def types(children: list) -> list:
    return [c["metadata"]["type"] for c in children]


def test_an_empty_tab_keeps_its_panel():
    out = wire({"type": "TabLayout", "tabs": [{"type": "Tab", "label": "Empty"}]})
    assert types(out["children"][0]["children"]) == ["Div"]


def test_a_split_layout_keeps_both_panes():
    out = wire({"type": "SplitLayout", "detail": {"type": "Text", "text": "Detail only"}})
    assert types(out["children"]) == ["Div", "Text"]


def test_an_empty_accordion_panel_keeps_its_body():
    out = wire({"type": "AccordionLayout", "panels": [{"type": "AccordionPanel", "label": "Off"}]})
    assert types(out["children"]) == ["AccordionPanel"]
    assert types(out["children"][0]["children"]) == ["Div"]
