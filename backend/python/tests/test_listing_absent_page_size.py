"""A search that names no page size is not a search for every row (Java's SearchRequestBuilder
passed ``size = 0`` through, which a store's default find reads as "every row"). This port was not
affected: no size — absent, null, blank — is the default page, and 0, a negative size or one past
the maximum is the maximum. The test pins it."""

import sys

import pytest

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name
from mateu_ui.uidl import Listing, ui

SEEN = {}


class Row:
    id: str = ""

    def __init__(self, id=""):
        self.id = id


@ui("unsized-rows")
class UnsizedRows(Listing[Row]):
    def search(self, request, http=None):
        SEEN["pageable"] = request.pageable
        return [Row(f"r{i}") for i in range(1000)]


MODULE = sys.modules[__name__]


def search(state):
    SEEN.clear()
    response = SyncHandler(MateuRegistry(MODULE)).handle(RunActionRq(
        route="/unsized-rows", consumed_route="/unsized-rows", server_side_type=type_name(UnsizedRows),
        action_id="search", initiator_component_id="c1", component_state=state,
    ))
    return SEEN["pageable"].size, len(response.fragments[0].data["crud"]["page"]["content"])


@pytest.mark.parametrize("state", [{}, {"size": None}, {"size": ""}, {"page": 0}])
def test_a_search_with_no_size_is_bounded_like_any_other(state):
    seen, rows = search(state)
    assert 1 <= seen <= 50 and rows == seen


@pytest.mark.parametrize("size", [0, -1, 100_000])
def test_every_row_and_more_than_the_maximum_are_the_maximum(size):
    assert search({"size": size}) == (500, 500)


def test_an_explicit_size_is_kept():
    assert search({"size": 50}) == (50, 50)


@pytest.mark.parametrize("size", ["abc", "1e3", [50], {"a": 1}, "  ", float("nan"), float("inf")])
def test_a_size_that_is_not_a_number_is_the_default_page(size):
    # it raised ValueError and the search answered an error; .NET and TypeScript answer the default
    assert search({"size": size}) == (10, 10)


@pytest.mark.parametrize("page", ["abc", None, "", [1]])
def test_a_page_that_is_not_a_number_is_the_first(page):
    assert search({"page": page, "size": 5}) == (5, 5)


def test_a_numeric_text_is_still_a_number():
    assert search({"size": " 25 "}) == (25, 25)
