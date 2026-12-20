"""A Badge with no colour travels with ``color: "normal"`` — what Java's ``Badge.color()`` answers
and what the header badges here already send (the ``page-suppliers`` corpus case pins it). The
content Badge used to omit it, so a Python page and a Java page drew different wires."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core.mapper import ReflectionMapper  # noqa: E402
from mateu_ui.core.yaml_preview import build_from_yaml  # noqa: E402
from mateu_ui.uidl import components as fluent  # noqa: E402


def color_of(component) -> object:
    dto = ReflectionMapper().map_component(component).model_dump(by_alias=True, mode="json")
    return dto["metadata"].get("color")


def test_a_badge_with_no_colour_is_normal():
    assert color_of(fluent.Badge(text="New")) == "normal"


def test_a_declared_colour_wins():
    assert color_of(fluent.Badge(text="Paid", color="success")) == "success"


def test_a_yaml_badge_with_no_colour_is_normal():
    assert color_of(build_from_yaml("type: Badge\ntext: New\n")) == "normal"
