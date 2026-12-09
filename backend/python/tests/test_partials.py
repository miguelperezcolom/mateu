"""Partials — the Python mirror of Java's ``PartialExpansionTest`` and .NET's ``PartialTests``.

A partial is a page-shaped thing with no page: one component, or a list of them, usable anywhere a
component is. The property that decides whether that sentence is true is that a partial standing for
several components **splices** into its parent rather than wrapping — otherwise "anywhere a
component is" quietly excludes forms and grids, the places reuse matters most.

As in Java, partials are resolved while the tree is built and never reach the wire, so no renderer
has to learn the concept.
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

HERE = Path(__file__).resolve().parent / "specs" / "ui"

from mateu_ui.core.partial_registry import PartialRegistry  # noqa: E402
from mateu_ui.core.yaml_preview import build_from_yaml  # noqa: E402
from mateu_ui.core.yaml_spec_loader import YamlSpecLoader  # noqa: E402


def partials() -> PartialRegistry:
    return PartialRegistry(str(HERE))


def describe(component) -> str:
    for attribute in ("field_id", "text"):
        value = getattr(component, attribute, None)
        if value:
            return value
    return type(component).__name__


def test_a_multi_component_partial_splices_into_its_parent_instead_of_nesting():
    # THE test. In a form, a wrapper would put two fields in one grid cell.
    layout = YamlSpecLoader(str(HERE)).load_spec("partial-page").layout

    assert [describe(c) for c in layout.content] == [
        "name",
        "street",
        "city",
        "Prices include VAT.",
    ]


def test_a_partial_file_that_is_just_a_component_needs_no_envelope():
    tree = build_from_yaml(
        "type: VerticalLayout\ncontent:\n  - type: Partial\n    ref: legal-notice\n", partials()
    )

    assert [describe(c) for c in tree.content] == ["Prices include VAT."]


def test_a_missing_ref_costs_the_partial_and_not_the_page():
    # A typo in one ref must not take down every page that mentions it.
    tree = build_from_yaml(
        "type: VerticalLayout\ncontent:\n  - type: Text\n    text: still here\n"
        "  - type: Partial\n    ref: no-such-thing\n",
        partials(),
    )

    assert [describe(c) for c in tree.content] == ["still here"]


def test_a_partial_cycle_is_dropped_rather_than_recursing_forever():
    tree = build_from_yaml(
        "type: VerticalLayout\ncontent:\n  - type: Partial\n    ref: loop-a\n", partials()
    )

    assert tree.content == ()


def test_a_partial_can_be_registered_in_code_and_wins_over_a_file_of_the_same_name():
    registry = partials()
    registry.register("legal-notice", [{"type": "Text", "text": "Registered in code."}])

    tree = build_from_yaml(
        "type: VerticalLayout\ncontent:\n  - type: Partial\n    ref: legal-notice\n", registry
    )

    assert [describe(c) for c in tree.content] == ["Registered in code."]


def test_a_layout_delta_page_has_no_layout_of_its_own():
    # A `layoutDelta:` is re-applied over the INFERRED layout (see test_layout_delta.py); the
    # envelope itself must never be rendered as a component.
    from mateu_ui.core.yaml_preview import parse_spec

    model_view, layout = parse_spec("viewModel: com.acme.Contact\nlayoutDelta:\n  order: [b, a]\n")

    assert model_view == "com.acme.Contact"
    assert layout is None


def test_a_partial_is_named_by_its_short_name_or_by_an_explicit_path_in_either_spelling():
    # the specs-relative path the ports took, and the classpath path Java's PartialRegistry takes
    for ref in (
        "legal-notice",
        "partials/legal-notice.yaml",
        "specs/ui/partials/legal-notice.yaml",
        "/specs/ui/partials/legal-notice.yaml",
    ):
        tree = build_from_yaml(f"type: VerticalLayout\ncontent:\n  - type: Partial\n    ref: {ref}\n", partials())
        assert [describe(c) for c in tree.content] == ["Prices include VAT."], ref


def test_a_partial_that_cannot_be_read_says_which_file_and_why(tmp_path, caplog):
    # It used to vanish without a word (Java: BrokenPartialSyncTest).
    (tmp_path / "partials").mkdir()
    (tmp_path / "partials" / "broken.yaml").write_text("content:\n  - type: Text\n    text: [unclosed\n")
    with caplog.at_level("WARNING", logger="mateu_ui.partials"):
        tree = build_from_yaml(
            "type: VerticalLayout\ncontent:\n  - type: Text\n    text: still here\n"
            "  - type: Partial\n    ref: broken\n",
            PartialRegistry(str(tmp_path)),
        )

    assert [describe(c) for c in tree.content] == ["still here"]
    assert any("partials/broken.yaml" in r.getMessage() for r in caplog.records)


from dataclasses import dataclass as _dataclass  # noqa: E402

from mateu_ui.uidl import ComponentTreeSupplier  # noqa: E402
from mateu_ui.uidl.components import Component, Text  # noqa: E402


class ClassPartialTree(ComponentTreeSupplier):
    def component(self):
        return Text(text="From a supplier")


@_dataclass
class ClassPartialComponent(Component):
    pass


def test_a_ref_naming_a_class_contributes_its_components():
    # Java: PartialRegistry.fromClass — a ComponentTreeSupplier its tree, a Component itself
    tree = build_from_yaml(
        "type: VerticalLayout\ncontent:\n"
        f"  - type: Partial\n    ref: {__name__}.ClassPartialTree\n"
        f"  - type: Partial\n    ref: {__name__}.ClassPartialComponent\n",
        partials(),
    )

    assert [describe(c) for c in tree.content] == ["From a supplier", "ClassPartialComponent"]


def test_a_dotted_ref_that_names_no_loaded_class_is_still_a_file():
    registry = partials()
    assert registry.from_class("legal-notice") is None
    assert registry.from_class("no.such.Module") is None  # nothing is ever imported for a ref
    assert registry.from_class("partials/legal-notice.yaml") is None
    assert registry.from_class("mateu_ui.uidl.components.Text") is None  # Mateu's own classes are no partials
