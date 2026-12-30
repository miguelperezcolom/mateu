"""``@meta`` (Java's ``@Meta``) and the documents port: ``DocumentRenderer`` and ``PageSetup``."""

from __future__ import annotations

import dataclasses

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from mateu_ui.core import ui_page
from mateu_ui.fastapi import add_mateu
from mateu_ui.uidl import DocumentRenderer, PageSetup, Paper, meta, title, ui

PAGE = "<html><head><title>AQUIELTITULODELAPAGINA</title></head><body></body></html>"


@ui("")
@title("Metas")
@meta(name="robots", content="noindex")
@meta(http_equiv="refresh", content="60")
@meta(name="quoted", content='a"<b>&')
class WithMetas:
    pass


@ui("")
class Plain:
    pass


def test_the_metas_of_the_ui_go_in_the_head_in_their_order():
    page = ui_page.render_index(PAGE, "", "T", app_type=WithMetas)
    head = page[:page.index("</head>")]
    first = '<meta name="robots" content="noindex">'
    second = '<meta http-equiv="refresh" content="60">'
    assert first + second + '<meta name="quoted" content="a&quot;&lt;b&gt;&amp;">' in head


def test_no_meta_is_added_without_one():
    assert "robots" not in ui_page.render_index(PAGE, "", "T", app_type=Plain)


def test_the_served_page_carries_them_at_a_mount_without_an_app(tmp_path, monkeypatch):
    (tmp_path / "_index.html").write_text(PAGE)
    app = FastAPI()
    add_mateu(app, WithMetas, ui=str(tmp_path))
    answer = TestClient(app).get("/", headers={"accept": "text/html"})
    assert '<meta name="robots" content="noindex">' in answer.text


def test_page_setup_has_java_s_defaults():
    a4 = PageSetup.a4()
    assert (a4.paper, a4.landscape, a4.margin_mm, a4.title, a4.header, a4.footer) == (
        Paper.A4, False, 18, None, None, "||{page} / {pages}")
    assert PageSetup.letter().paper is Paper.LETTER
    assert (Paper.A4.width_pt, Paper.A4.height_pt) == (595.28, 841.89)
    assert (Paper.LETTER.width_pt, Paper.LETTER.height_pt) == (612, 792)
    wider = a4.with_landscape(True).with_margin_mm(5).with_title("t").with_header("h").with_footer(None)
    assert (wider.landscape, wider.margin_mm, wider.title, wider.header, wider.footer) == (True, 5, "t", "h", None)
    assert a4.landscape is False


def test_a_page_setup_fills_what_is_missing_and_cannot_be_changed():
    assert PageSetup(paper=None, margin_mm=0).paper is Paper.A4
    assert PageSetup(margin_mm=-1).margin_mm == 18
    assert PageSetup().footer is None
    with pytest.raises(dataclasses.FrozenInstanceError):
        PageSetup().landscape = True  # type: ignore[misc]


def test_a_renderer_is_the_application_s():
    class Fake(DocumentRenderer):
        def render(self, html, setup):
            return f"{setup.paper.name}:{html}".encode()

    assert Fake().media_type == "application/pdf"
    assert Fake().render_a4("x") == b"A4:x"
    with pytest.raises(TypeError):
        DocumentRenderer()  # type: ignore[abstract]
