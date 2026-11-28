"""``add_mateu(ui=…)``: this server serves a web renderer's page like a Java app does — until
2026-10-17 it answered the sync API only and a first-time user had nothing to open in a browser.
The renderer is the ``static/`` folder of the mateu-vaadin / mateu-redwood jar (here: the one
checked into the repo) or the jar itself; the page answers the mount and its deep links, the assets
the origin root, and the API is never answered with the page."""

from __future__ import annotations

import sys
import zipfile
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

fastapi = pytest.importorskip("fastapi")
from fastapi import FastAPI  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from mateu_ui.core import ui_page  # noqa: E402
from mateu_ui.fastapi import add_mateu  # noqa: E402
from mateu_ui.uidl import app as mateu_app, menu_item, title, ui  # noqa: E402

MODULE = sys.modules[__name__]
VAADIN_STATIC = Path(__file__).resolve().parents[3] / "backend/shared/frontend/vaadin-lit/src/main/resources/static"


@ui("ui-probe")
@title("Probe")
class Probe:
    name: str = "x"


@mateu_app("Shop console")
class ShopApp:
    probe = menu_item("Probe", Probe)


def client(ui, base_url: str = "", **kwargs) -> TestClient:
    app = FastAPI()
    add_mateu(app, MODULE, base_url=base_url, ui=ui, **kwargs)

    @app.get("/mine")
    def mine():
        return {"mine": True}

    # a browser navigation; a `*/*` (fetch, curl) is a data fetch and never gets the page (Java's rule)
    return TestClient(app, headers={"accept": "text/html,application/xhtml+xml,*/*;q=0.8"})


@pytest.fixture(scope="module")
def vaadin_static() -> Path:
    if not (VAADIN_STATIC / "_index.html").is_file():
        pytest.skip("the Vaadin renderer bundle is not checked out next to this test")
    return VAADIN_STATIC


def test_without_a_renderer_the_server_answers_the_api_only(monkeypatch):
    monkeypatch.delenv(ui_page.ENV_VAR, raising=False)
    c = client(None)
    assert c.get("/", headers={"accept": "application/json"}).status_code == 404
    assert c.post("/mateu/v3/sync", json={"route": "ui-probe"}).status_code == 200


def test_without_a_renderer_a_browser_at_the_mount_gets_a_hint_not_a_json_404(monkeypatch):
    monkeypatch.delenv(ui_page.ENV_VAR, raising=False)
    for base_url, mount in (("", "/"), ("/shop", "/shop")):
        c = client(None, base_url=base_url)
        page = c.get(mount)
        assert page.status_code == 404  # there is still no page here
        assert page.headers["content-type"].startswith("text/html")
        assert "MATEU_UI" in page.text
        assert f"POST {base_url}/mateu/v3/sync/{{route}}" in page.text
        # a data fetch, a deep link and the API keep their plain 404s; the app's own routes win
        assert c.get(mount, headers={"accept": "*/*"}).headers["content-type"].startswith("application/json")
        assert "MATEU_UI" not in c.get(base_url + "/somewhere").text
        assert c.get("/mine").json() == {"mine": True}


def test_the_page_is_served_at_the_mount_and_its_deep_links_aimed_at_the_mount(vaadin_static):
    c = client(vaadin_static)
    home = c.get("/")
    assert home.status_code == 200
    assert home.headers["content-type"].startswith("text/html")
    assert home.headers["cache-control"] == "no-cache"
    assert '<mateu-ui baseUrl="" pathPrefix="" style="width:100%;height:100vh;"></mateu-ui>' in home.text
    assert "<title>Shop console</title>" in home.text  # the app's title, like Java's index
    assert "AQUIELTITULODELAPAGINA" not in home.text and "<!-- AQUIUI -->" not in home.text
    assert "AQUI" not in home.text and "vite.svg" not in home.text  # the shipped template: no marker
    assert ui_page.DEFAULT_FAVICON in home.text
    assert "text/mateu-deferred" in home.text  # the deferred-boot replayer travels with the page
    assert '<script type="module" crossorigin src="/assets/mateu-vaadin.js">' in home.text

    deep = c.get("/ui-probe", headers={"accept": "text/html,application/xhtml+xml"})
    assert deep.status_code == 200 and "<mateu-ui" in deep.text
    assert c.get("/ui-probe/7/edit").status_code == 200  # any depth
    # a record whose id has a dot (a username, a version) is a route, not a file (Java's SpaFallback)
    dotted = c.get("/ui-probe/ana.perez", headers={"accept": "text/html"})
    assert dotted.status_code == 200 and "<mateu-ui" in dotted.text
    assert c.get("/ui-probe/missing.js", headers={"accept": "text/html"}).status_code == 404


def test_the_page_paints_a_loader_before_the_bundle_runs(vaadin_static):
    """The Vaadin page painted nothing until its bundle ran (4 s on a 3G phone): it carries a
    CSS-only pre-boot loader, after the root element (so the served <mateu-ui> keeps it), hidden
    once <mateu-ui> is defined — and no script of its own (script-src 'self')."""
    page = client(vaadin_static).get("/").text
    assert page.index("</mateu-ui>") < page.index('class="mateu-preboot"')
    # whitespace aside: the build may minify the page's own <style>
    assert "mateu-ui:defined~.mateu-preboot{display:none" in "".join(page.split())
    assert "prefers-reduced-motion" in page
    loader = page[page.index("<!-- Pre-boot loader") : page.index("</body>")]
    assert "<script" not in loader  # CSS only: adds nothing script-src has to allow


def test_the_renderers_assets_are_served_at_the_origin_root(vaadin_static):
    c = client(vaadin_static)
    js = c.get("/assets/mateu-vaadin.js")
    assert js.status_code == 200
    assert js.headers["content-type"].startswith("text/javascript")
    assert js.headers["cache-control"] == "no-cache"  # no hash in the name: revalidate (Java's rule)
    css = c.get("/assets/index.css")
    assert css.status_code == 200 and css.headers["content-type"].startswith("text/css")
    assert c.get("/assets/mateu-icon.svg").headers["content-type"].startswith("image/svg+xml")
    assert c.get("/assets/nope.js").status_code == 404
    # a path can never escape the renderer's folder (the client normalises `..`; the server must too)
    files = ui_page.RendererFiles.at(vaadin_static)
    assert files.read("../pom.xml") is None and files.read("assets/../../pom.xml") is None
    assert files.read("assets/index.css") is not None


def test_the_renderers_page_for_a_cdn_is_never_served(vaadin_static):
    """The jar's static/index.html is the page for a CDN (no backend fills it): a backend answers
    404 for it, as before the jar carried it — never a page aimed at nothing."""
    assert (vaadin_static / "index.html").is_file()
    c = client(vaadin_static, "/app")
    assert c.get("/index.html").status_code == 404
    assert c.get("/index.html", headers={"accept": "text/html"}).status_code == 404
    assert 'name="mateu-backend"' not in c.get("/app", headers={"accept": "text/html"}).text


def test_the_renderers_text_assets_are_gzipped_to_a_browser_that_accepts_it(vaadin_static):
    """Java's AssetCompression: the bundles travel gzipped (2.6 MB → 0.65 MB on a first load)."""
    c = client(vaadin_static)
    raw = (vaadin_static / "assets/mateu-vaadin.js").read_bytes()
    gz = c.get("/assets/mateu-vaadin.js", headers={"accept-encoding": "gzip, br"})
    assert gz.status_code == 200
    assert gz.headers["content-encoding"] == "gzip"
    assert gz.headers["vary"] == "Accept-Encoding"
    assert int(gz.headers["content-length"]) < len(raw) / 2
    assert gz.content == raw  # httpx inflates it
    plain = c.get("/assets/mateu-vaadin.js", headers={"accept-encoding": "identity"})
    assert "content-encoding" not in plain.headers and plain.content == raw
    assert plain.headers["vary"] == "Accept-Encoding"
    assert ui_page.accepts_gzip("gzip;q=0") is False and ui_page.accepts_gzip("*") is True


def test_the_renderers_assets_carry_validators_and_a_repeat_visit_costs_a_304(vaadin_static, tmp_path):
    """Java's StaticAssetCaching: ETag + Last-Modified on every asset, 304 with no body when the
    browser revalidates (``no-cache``) an unchanged one — each encoding with its own validator."""
    c = client(vaadin_static)
    plain = c.get("/assets/mateu-vaadin.js", headers={"accept-encoding": "identity"})
    etag = plain.headers["etag"]
    assert etag.startswith('W/"') and not etag.endswith('-gzip"')
    assert plain.headers["last-modified"].endswith("GMT")
    again = c.get("/assets/mateu-vaadin.js", headers={"accept-encoding": "identity", "if-none-match": etag})
    assert again.status_code == 304 and again.content == b""
    assert again.headers["etag"] == etag and again.headers["cache-control"] == "no-cache"
    gz = c.get("/assets/mateu-vaadin.js", headers={"accept-encoding": "gzip"})
    assert gz.headers["etag"] == etag[:-1] + '-gzip"'
    # the identity validator does not validate the gzip variant (nor the reverse)
    assert c.get("/assets/mateu-vaadin.js", headers={"accept-encoding": "gzip", "if-none-match": etag}).status_code == 200
    assert (
        c.get("/assets/mateu-vaadin.js", headers={"accept-encoding": "gzip", "if-none-match": gz.headers["etag"]}).status_code
        == 304
    )
    css = c.get("/assets/index.css")
    assert c.get("/assets/index.css", headers={"if-modified-since": css.headers["last-modified"]}).status_code == 304
    assert c.get("/assets/index.css", headers={"if-modified-since": "Thu, 01 Jan 1970 00:00:00 GMT"}).status_code == 200
    # If-None-Match decides when present, whatever If-Modified-Since says
    assert (
        c.get(
            "/assets/index.css",
            headers={"if-none-match": 'W/"other"', "if-modified-since": css.headers["last-modified"]},
        ).status_code
        == 200
    )
    # a jar is read in place: its entries carry validators too
    jar = tmp_path / "mateu-vaadin.jar"
    with zipfile.ZipFile(jar, "w") as out:
        out.write(vaadin_static / "_index.html", "static/_index.html")
        out.write(vaadin_static / "assets/index.css", "static/assets/index.css")
    from_jar = client(jar).get("/assets/index.css")
    assert from_jar.status_code == 200 and from_jar.headers["etag"].startswith('W/"')
    assert client(jar).get("/assets/index.css", headers={"if-none-match": from_jar.headers["etag"]}).status_code == 304
    # the page itself carries no validator (it is rendered per request)
    assert "etag" not in c.get("/").headers


def test_assets_are_read_off_the_event_loop_and_a_304_reads_nothing(vaadin_static, monkeypatch):
    """GA review (ports 8): the stat, the read and the gzip run in a worker thread — the event loop
    serving sync calls and SSE heartbeats is never blocked on a 2.6 MB inflate — and a revalidation
    that ends in a 304 reads no bytes at all."""
    import threading

    loop_threads: set[int] = set()
    reads: list[tuple[str, int]] = []
    original_read = ui_page.RendererFiles.read

    def counting_read(self, relative):
        reads.append((relative, threading.get_ident()))
        return original_read(self, relative)

    monkeypatch.setattr(ui_page.RendererFiles, "read", counting_read)
    monkeypatch.setattr(ui_page, "_GZIPS", {})  # nothing compressed yet: the first answer reads
    c = client(vaadin_static)

    @c.app.middleware("http")
    async def remember_the_loop(request, call_next):  # runs ON the event loop
        loop_threads.add(threading.get_ident())
        return await call_next(request)

    first = c.get("/assets/mateu-vaadin.js", headers={"accept-encoding": "gzip"})
    assert first.status_code == 200
    asset_reads = [t for r, t in reads if r.endswith("mateu-vaadin.js")]
    assert asset_reads and loop_threads and not (set(asset_reads) & loop_threads)
    reads.clear()
    again = c.get("/assets/mateu-vaadin.js", headers={"accept-encoding": "gzip", "if-none-match": first.headers["etag"]})
    assert again.status_code == 304
    assert [r for r, _ in reads if r.endswith("mateu-vaadin.js")] == []


def test_another_spelling_of_an_asset_path_is_not_a_file(vaadin_static):
    """``/assets//x.js`` named the same file under another key: one cache entry per spelling, an
    unauthenticated way to grow the gzip cache (the .NET S8 twin)."""
    files = ui_page.RendererFiles.at(vaadin_static)
    assert files.read("assets//index.css") is None and files.stamp("assets/./index.css") is None
    c = client(vaadin_static)
    assert c.get("/assets//mateu-vaadin.js", headers={"accept-encoding": "gzip"}).status_code == 404


def test_the_api_and_the_apps_own_routes_are_never_answered_with_the_page(vaadin_static):
    c = client(vaadin_static)
    # an API miss stays a miss (a data fetch to a missing endpoint must never get the index)
    assert c.get("/mateu/v3/nothing").status_code in (404, 405)
    assert c.post("/mateu/v3/sync", json={"route": "ui-probe"}).status_code == 200
    # a deep link asked for as JSON is a data fetch, not a navigation
    assert c.get("/ui-probe", headers={"accept": "application/json"}).status_code == 404
    # the app's own routes win, registered before or after add_mateu
    assert c.get("/mine").json() == {"mine": True}


def test_a_mount_serves_its_page_under_its_prefix_only(vaadin_static):
    c = client(vaadin_static, base_url="/shop")
    for path in ("/shop", "/shop/", "/shop/ui-probe"):
        r = c.get(path)
        assert r.status_code == 200, path
        assert '<mateu-ui baseUrl="/shop" pathPrefix="/shop"' in r.text
    assert c.get("/other").status_code == 404
    assert c.get("/assets/mateu-vaadin.js").status_code == 200  # assets stay at the origin root
    assert c.post("/shop/mateu/v3/sync", json={"route": "ui-probe"}).status_code == 200


def test_the_renderer_jar_itself_can_be_served(vaadin_static, tmp_path):
    jar = tmp_path / "mateu-vaadin-3.0-test.jar"
    with zipfile.ZipFile(jar, "w") as z:
        z.write(vaadin_static / "_index.html", "static/_index.html")
        z.write(vaadin_static / "assets" / "index.css", "static/assets/index.css")
        z.writestr("META-INF/MANIFEST.MF", "Manifest-Version: 1.0\n")
    c = client(str(jar))
    assert "<mateu-ui" in c.get("/").text
    assert c.get("/assets/index.css").status_code == 200
    # only the renderer's own files: a path that is not an asset is a route (the page answers it,
    # as on Java), an asset outside static/ is a 404
    assert "Manifest-Version" not in c.get("/META-INF/MANIFEST.MF").text
    assert c.get("/META-INF/missing.js").status_code == 404


def test_the_renderer_comes_from_the_environment_when_not_passed(vaadin_static, monkeypatch):
    monkeypatch.setenv(ui_page.ENV_VAR, str(vaadin_static))
    assert "<mateu-ui" in client(None).get("/").text


def test_a_wrong_location_fails_at_startup_not_at_the_first_request(tmp_path):
    with pytest.raises(FileNotFoundError):
        client(tmp_path / "missing")
    (tmp_path / "notarenderer").mkdir()
    with pytest.raises(FileNotFoundError, match="_index.html"):
        client(tmp_path / "notarenderer")


def test_a_served_page_carries_no_template_marker_and_mateus_favicon():
    # the shape of the renderer templates (Vaadin: favicon marker; Redwood/VB: keycloak + js markers)
    html = (
        "<html><head><!-- AQUIFAVICON --><!-- AQUIKEYCLOAK --><title>AQUIELTITULODELAPAGINA</title>"
        '<!-- AQUIJS --><script src="/x.js"></script><!-- HASTAAQUIJS --></head>'
        "<body><!-- AQUIUI --><p>x</p><!-- HASTAAQUIUI --></body></html>"
    )
    page = ui_page.render_index(html, "/admin", "T")
    assert "AQUI" not in page and "vite.svg" not in page
    assert ui_page.DEFAULT_FAVICON in page
    assert ui_page.DEFAULT_FAVICON == '<link rel="icon" type="image/svg+xml" href="/assets/mateu-icon.svg" />'
    assert '<script src="/x.js"></script>' in page


def test_mount_ui_mirrors_javas_index_page():
    html = "<html><title>AQUIELTITULODELAPAGINA</title><body><!-- AQUIUI --><p>x</p><!-- HASTAAQUIUI --></body></html>"
    out = ui_page.render_index(html, '/a"b', "T")
    assert '<mateu-ui baseUrl="/a&quot;b" pathPrefix="/a&quot;b" style="width:100%;height:100vh;"></mateu-ui>' in out
    assert "<p>x</p>" not in out and out.endswith("</mateu-ui>" + ui_page.DEFERRED_BOOT + "</body></html>")
    assert ui_page.mount_ui("<html>no markers</html>", "") == "<html>no markers</html>"
    assert ui_page.spa_candidate("/orders/7") and not ui_page.spa_candidate("/mateu/v3/x")
    assert not ui_page.spa_candidate("/") and not ui_page.spa_candidate("/a.js")
    assert ui_page.spa_candidate("/people/ana.perez") and ui_page.spa_candidate("/versions/1.2")
    assert not ui_page.spa_candidate("/assets/x.CSS") and not ui_page.spa_candidate("/f.woff2?v=1")
    assert ui_page.accepts_html(None) and ui_page.accepts_html("text/html,*/*")
    assert not ui_page.accepts_html("application/json")
    assert ui_page.cache_control_for("/version_123/x.js") == ui_page.IMMUTABLE_CACHE_CONTROL
    assert ui_page.cache_control_for("/_redwood/app.js") == "no-cache"
    assert ui_page.cache_control_for("/vite.svg") is None


def test_behind_a_prefix_stripping_proxy_the_page_is_written_for_the_public_path(vaadin_static, monkeypatch):
    # the proxy serves the app at /crm/ and forwards /shop/… (Java's PublicBase / mateu.public-base-path)
    monkeypatch.delenv("MATEU_PUBLIC_BASE_PATH", raising=False)
    c = client(vaadin_static, base_url="/shop", public_base_path="/crm")
    html = c.get("/shop/orders/1").text
    assert '<mateu-ui baseUrl="/crm/shop" pathPrefix="/crm/shop" publicBase="/crm"' in html
    assert 'src="/crm/assets/mateu-vaadin.js"' in html
    assert '="/assets/' not in html
    assert 'href="/crm/shop/mateu/v3/pwa/manifest.webmanifest"' in html
    # the API and the assets answer the path the proxy forwards
    assert c.get("/assets/mateu-vaadin.js").status_code == 200
    assert c.get("/shop/mateu/v3/pwa/sw.js").headers["service-worker-allowed"] == "/crm/shop"


def test_under_an_asgi_root_path_the_page_is_written_for_it(vaadin_static, monkeypatch):
    monkeypatch.delenv("MATEU_PUBLIC_BASE_PATH", raising=False)
    app = FastAPI(root_path="/crm")
    add_mateu(app, MODULE, base_url="/shop", ui=vaadin_static)
    c = TestClient(app, headers={"accept": "text/html,application/xhtml+xml,*/*;q=0.8"}, root_path="/crm")
    html = c.get("/shop").text
    assert '<mateu-ui baseUrl="/crm/shop" pathPrefix="/crm/shop" publicBase="/crm"' in html
    assert 'src="/crm/assets/mateu-vaadin.js"' in html


def test_the_public_base_is_a_plain_path_and_rewrites_root_relative_urls():
    from mateu_ui.core import public_base, pwa

    assert public_base.normalize("/crm/") == "/crm"
    assert public_base.normalize("/edge, /inner") == "/edge"
    assert public_base.normalize('/"><script>') == ""
    assert public_base.normalize("//evil.example") == ""
    assert public_base.of("/app", "/sales") == "/sales/app"
    page = "<base href=\"/\"><script src=\"/assets/a.js\"></script><link href=\"//cdn/x.css\"><script>c={BASE_URL: '/_redwood/'}</script>"
    out = public_base.rewrite(page, "/crm")
    assert '<base href="/crm/">' in out
    assert 'src="/crm/assets/a.js"' in out
    assert 'href="//cdn/x.css"' in out
    assert "BASE_URL: '/crm/_redwood/'" in out
    assert public_base.rewrite(page, "") == page
    assert pwa.static_folders('<script src="/crm/assets/a.js"></script><script src="/crm/x.js"></script>', "/crm") == [
        "/crm/assets/"
    ]


PRIMER_STATIC = Path(__file__).resolve().parents[3] / "backend/shared/frontend/primer/src/main/resources/static"


def test_the_primer_renderer_is_served_like_any_web_renderer(caplog, tmp_path, monkeypatch):
    """The mateu-primer jar's static/ (Primer React): its page at the mount and deep links, its
    entry script, a lazy chunk and its stylesheet at the origin root — and a descriptor naming
    another renderer is warned at startup."""
    if not (PRIMER_STATIC / "_index.html").is_file():
        pytest.skip("the Primer renderer bundle is not checked out next to this test")
    import logging

    (tmp_path / "project.yaml").write_text("type: Project\nrenderer: vaadin\n")
    monkeypatch.setenv("MATEU_SPECS_DIR", str(tmp_path))
    with caplog.at_level(logging.WARNING, logger="mateu.project"):
        c = client(PRIMER_STATIC)
    home = c.get("/")
    assert home.status_code == 200 and '<mateu-ui baseUrl=""' in home.text
    assert 'src="/assets/mateu-primer.js"' in home.text
    assert c.get("/ui-probe/7", headers={"accept": "text/html"}).status_code == 200
    script = c.get("/assets/mateu-primer.js", headers={"accept": "*/*"})
    assert script.status_code == 200 and "javascript" in script.headers["content-type"]
    assert c.get("/assets/mateu-primer.css", headers={"accept": "*/*"}).status_code == 200
    lazy = next(p.name for p in (PRIMER_STATIC / "assets").glob("mateu-primer-visual-*.js"))
    assert c.get("/assets/" + lazy, headers={"accept": "*/*"}).status_code == 200
    assert any("says renderer: vaadin, but this server serves primer" in r.getMessage() for r in caplog.records)


UI5_STATIC = Path(__file__).resolve().parents[3] / "backend/shared/frontend/ui5/src/main/resources/static"


def test_the_ui5_renderer_is_served_like_any_web_renderer(caplog, tmp_path, monkeypatch):
    """The mateu-ui5 jar's static/ (UI5 Web Components): its page at the mount and deep links, its
    entry script, a lazy chunk and its stylesheet at the origin root — and a descriptor naming
    another renderer is warned at startup."""
    if not (UI5_STATIC / "_index.html").is_file():
        pytest.skip("the SAP renderer bundle is not checked out next to this test")
    import logging

    (tmp_path / "project.yaml").write_text("type: Project\nrenderer: vaadin\n")
    monkeypatch.setenv("MATEU_SPECS_DIR", str(tmp_path))
    with caplog.at_level(logging.WARNING, logger="mateu.project"):
        c = client(UI5_STATIC)
    home = c.get("/")
    assert home.status_code == 200 and '<mateu-ui baseUrl=""' in home.text
    assert 'src="/assets/mateu-ui5.js"' in home.text
    assert c.get("/ui-probe/7", headers={"accept": "text/html"}).status_code == 200
    script = c.get("/assets/mateu-ui5.js", headers={"accept": "*/*"})
    assert script.status_code == 200 and "javascript" in script.headers["content-type"]
    assert c.get("/assets/mateu-ui5.css", headers={"accept": "*/*"}).status_code == 200
    lazy = next(p.name for p in (UI5_STATIC / "assets").glob("mateu-ui5-visual-*.js"))
    assert c.get("/assets/" + lazy, headers={"accept": "*/*"}).status_code == 200
    assert any("says renderer: vaadin, but this server serves ui5" in r.getMessage() for r in caplog.records)


SLDS_STATIC = Path(__file__).resolve().parents[3] / "backend/shared/frontend/slds/src/main/resources/static"


def test_the_salesforce_renderer_is_served_like_any_web_renderer(caplog, tmp_path, monkeypatch):
    """The mateu-slds jar's static/ (SLDS blueprints): its page, entry script, stylesheet and a lazy
    chunk, and the startup warning when the descriptor names another renderer."""
    if not (SLDS_STATIC / "_index.html").is_file():
        pytest.skip("the Salesforce renderer bundle is not checked out next to this test")
    import logging

    (tmp_path / "project.yaml").write_text("type: Project\nrenderer: vaadin\n")
    monkeypatch.setenv("MATEU_SPECS_DIR", str(tmp_path))
    with caplog.at_level(logging.WARNING, logger="mateu.project"):
        c = client(SLDS_STATIC)
    home = c.get("/")
    assert home.status_code == 200 and '<mateu-ui baseUrl=""' in home.text
    assert 'src="/assets/mateu-slds.js"' in home.text
    assert c.get("/assets/mateu-slds.js", headers={"accept": "*/*"}).status_code == 200
    assert c.get("/assets/mateu-slds.css", headers={"accept": "*/*"}).status_code == 200
    lazy = next(p.name for p in (SLDS_STATIC / "assets").glob("mateu-slds-visual-*.js"))
    assert c.get("/assets/" + lazy, headers={"accept": "*/*"}).status_code == 200
    assert any("says renderer: vaadin, but this server serves slds" in r.getMessage() for r in caplog.records)
