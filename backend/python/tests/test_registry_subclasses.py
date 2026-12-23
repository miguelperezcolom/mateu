"""A subclass with no decorator of its own does not take the route of its parent, nor the home of the application."""

from mateu_ui.core.registry import MateuRegistry, type_name
from mateu_ui.uidl import app, ui


@ui("kept")
class Kept:
    pass


class Below(Kept):
    pass


@ui("routed")
class Routed(Kept):
    pass


@ui("")
@app("Home")
class Home:
    pass


class BelowHome(Home):
    pass


@ui("kept")
class Same:
    pass


def test_the_parent_keeps_its_route_and_the_home():
    registry = MateuRegistry(Kept, Below, Routed, Home, BelowHome)
    assert registry.resolve(None, "kept") is Kept
    assert registry.resolve(None, "routed") is Routed
    assert registry.resolve(None, "") is Home
    assert registry.app_type is Home


def test_two_that_declare_the_same_route_keep_it_both_for_what_its_file_says():
    registry = MateuRegistry(Kept, Same)
    assert registry.routes_of(type_name(Kept)) == registry.routes_of(type_name(Same)) == ["kept"]
