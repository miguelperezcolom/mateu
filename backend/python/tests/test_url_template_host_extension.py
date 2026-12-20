"""Client state cannot extend the host of a configured origin in a proxied url. A template may
start with a configured base (``${secret.API}/people/${state.id}``); only that placeholder counted
as the origin. When the secret names a host and no path, a value right after it is still inside the
authority, and path encoding leaves ``.``, ``-`` and alphanumerics alone:
``${secret.API}${state.x}`` with x=.evil.example made the SERVER call
https://api.example.com.evil.example (Java's TemplateInterpolator.authorityOpen)."""

import pytest

from mateu_ui.core.url_template import interpolate_url, resolve_expression, template_text

SECRETS = {"HOST": "https://api.example.com", "BASE": "https://api.example.com/v1"}


def url(template, state, route=None):
    return interpolate_url(
        template, lambda e: template_text(resolve_expression(e, state, SECRETS.get, route or {}))
    )


@pytest.mark.parametrize("template, state, route", [
    ("${secret.HOST}${state.x}", {"x": ".evil.example"}, {}),
    ("${secret.HOST}:${state.port}", {"port": "22"}, {}),
    ("${secret.HOST}.${route.tld}/x", {}, {"tld": "evil"}),
    ("${secret.HOST}${encodeURIComponent(state.x)}", {"x": ".evil.example"}, {}),
])
def test_a_value_right_after_a_configured_host_is_refused(template, state, route):
    with pytest.raises(ValueError, match="cannot choose the origin"):
        url(template, state, route)


def test_a_base_with_a_path_keeps_taking_a_value_and_a_path_or_query_after_the_host_is_fine():
    assert url("${secret.BASE}${state.x}", {"x": "-beta"}) == "https://api.example.com/v1-beta"
    assert url("${secret.HOST}/people/${state.id}", {"id": 7}) == "https://api.example.com/people/7"
    assert url("${secret.HOST}?q=${state.q}", {"q": "a b"}) == "https://api.example.com?q=a%20b"
