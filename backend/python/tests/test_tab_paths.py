"""Tab paths (conformance/client/tab-paths.json, `selected`): which tab of a strip a URL opens.

The keys of tabs that are URLs (``Tab(key=…)``) are a SUFFIX of the record level, outermost first:
``/hotels/42/conditions/prices`` opens ``conditions`` in the outer strip and ``prices`` in the
strip that tab holds. The server marks those tabs active (``routed_tabs.selected_index``); the
corpus is shared with Java, .NET and every renderer.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from mateu_ui.core import routed_tabs

CORPUS = Path(__file__).resolve().parents[3] / "conformance" / "client" / "tab-paths.json"
CASES = json.loads(CORPUS.read_text())["selected"]


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_a_strip_opens_the_tab_its_path_names(case):
    assert routed_tabs.selected_index(case["path"], case["ancestors"], case["keys"]) == case["expected"]


def test_a_tab_names_its_strips_ancestors_while_its_content_is_mapped():
    assert routed_tabs.enclosing_tab_keys() == ()
    with routed_tabs.within_tab("conditions"):
        with routed_tabs.within_tab(None):
            with routed_tabs.within_tab("prices"):
                assert routed_tabs.enclosing_tab_keys() == ("conditions", "prices")
    assert routed_tabs.enclosing_tab_keys() == ()
