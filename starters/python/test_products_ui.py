"""Drive the Products CRUD like a user, without a browser or server."""

from copy import deepcopy

import pytest
from mateu_ui.testing import MateuTest

import views


@pytest.fixture
def mateu(monkeypatch):
    # Give each test its own store; pytest restores the original even on failure.
    monkeypatch.setattr(views, "_STORE", deepcopy(views._STORE))
    # Reserve the Java test's product code only in this isolated store.
    views.Products().delete("P-100")
    return MateuTest(views)


def test_the_listing_shows_the_products(mateu):
    listing = mateu.open("/products").listing()
    assert listing.total == 4
    assert listing.row(0)["name"] == "Espresso machine"


def test_the_search_box_finds_a_product(mateu):
    products = mateu.open("/products")
    products.listing().search("grinder")
    assert [row["name"] for row in products.listing().rows] == ["Coffee grinder"]


def test_a_new_product_is_saved(mateu):
    form = mateu.open("/products").button("New").press()
    form.field("id").set("P-100")
    form.field("name").set("Tamper")
    form.field("price").set(19.5)
    form.field("status").set(views.ProductStatus.Available)
    form.button("Save").press()

    assert views.Products().get("P-100").name == "Tamper"


def test_a_product_without_a_name_is_rejected(mateu):
    form = mateu.open("/products").button("New").press()
    form.field("id").set("P-100")
    form.button("Save").press()

    assert form.last_message.is_error
    assert views.Products().get("P-100") is None


def test_a_row_opens_the_product(mateu):
    detail = mateu.open("/products")
    detail.listing().row("Milk frother").open()
    assert detail.route == "/products/P-003"
    assert detail.field("name").value == "Milk frother"
