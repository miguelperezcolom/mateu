"""What a field holds is read, to be sent or written as text, only where the code asks who is reading. A function that
reads ``getattr(x, f.name)`` and does not ask says here why it may."""

import ast
import pathlib

import mateu_ui.core

CORE = pathlib.Path(mateu_ui.core.__file__).parent
ASKS = {
    "_permitted", "permitted_in", "may_read", "may_write", "theirs", "unreadable", "_unreadable", "readable", "visible",
    "editable", "said", "_group_text",
}
ALLOWED = {
    "walks a definition or a component, not a record of the application": {
        "action_enablement.py:_find_button", "action_guard.py:_walk", "component_registry.py:component_refs_in",
        "component_registry.py:as_read_only", "component_registry.py:component_field_ids_in",
        "yaml_spec_loader.py:definition_sources", "yaml_spec_loader.py:required_field_validations",
    },
    "compares or tells apart what the server has: nothing of it is sent": {
        "nested_lookups.py:action_ids", "nested_lookups.py:find",
        "held_values.py:_has", "held_values.py:in_part", "held_values.py:_has_something", "held_values.py:of_other_class", "held_values.py:text_of", "page_scope.py:_holds",
        "page_scope.py:_at", "page_scope.py:check", "sync_handler/helpers.py:under_parent",
        "sync_handler/crud.py:_version_of", "editable_now.py:_walk", "offline.py:corpus_type", "row_buttons.py:offered",
    },
    "is given the fields the caller may read": {
        "mapper/fields.py:map_field", "mapper/fields.py:map_holder_field", "mapper/fields.py:_nested_form_actions",
        "mapper/layout.py:_foldout_empty", "nested_forms.py:nested_value",
        "mapper/more_components.py:_jsonable", "sync_handler/search.py:_with_lookup_labels",
    },
    "says what is wrong in what the caller has just sent": {
        "offline.py:_field_errors", "validation.py:row_violations",
        "validation.py:_nested_of", "validation.py:violations", "validation.py:_violations",
    },
}


def _reads(node: ast.AST) -> bool:
    return (
        isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == "getattr"
        and len(node.args) > 1 and isinstance(node.args[1], ast.Attribute) and node.args[1].attr == "name"
    )


def _unasked(path: pathlib.Path) -> set[str]:
    found = set()

    def walk(node: ast.AST, inside: list) -> None:
        for child in ast.iter_child_nodes(node):
            if isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef)):
                walk(child, [*inside, child])
                continue
            if _reads(child) and inside:
                names = {getattr(n, "attr", None) or getattr(n, "id", None) for n in ast.walk(inside[0])}
                if not names & ASKS:
                    found.add(f"{path.relative_to(CORE).as_posix()}:{inside[0].name}")
            walk(child, inside)

    walk(ast.parse(path.read_text()), [])
    return found


def test_a_value_is_read_where_the_code_asks_who_reads():
    found = {one for path in CORE.rglob("*.py") for one in _unasked(path)}
    allowed = set().union(*ALLOWED.values())
    assert found - allowed == set(), "ask mapper._permitted(f), or write the value with held_values.said"
    assert allowed - found == set(), "no longer reads: take it out of the list"
