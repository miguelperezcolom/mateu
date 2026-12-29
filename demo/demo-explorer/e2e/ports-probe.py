"""Open native screens on real Mateu servers and run shared layout checks separately."""
import importlib.util
import json
import os
from pathlib import Path
import re
import runpy
import subprocess
import sys
import tempfile

demo = Path(__file__).resolve().parents[1]
repo = demo.parents[1]
ports = demo / "src/main/ports"
os.chdir(demo)
expected = json.loads((demo / "e2e/components.json").read_text())
screens = json.loads((demo / "e2e/screens.json").read_text())
layouts = sorted(f.parent for f in ports.glob("*/*/*.java") if "MateuTest" in f.read_text())


def examples(ext):
    for key in expected:
        entry = (demo / f"src/main/resources/explorer/entries/components/{key}.yaml").read_text()

        def file(suffix):
            return demo / re.search(r"path: (src/main/ports/[^ }]+\." + suffix + r")\b", entry)[1]

        route = "/booking" if key == "form" else "/" + file("ts").stem
        yield key, file(ext), file("cs").stem, route

    for key, screen in screens.items():
        area = screen.get("area", "behaviour")
        folder = ports / area / key
        if ext == "py" and screen.get("python"):
            source = folder / screen["python"]
        else:
            source, = (f for f in folder.glob("*." + ext) if "MateuTest" not in f.read_text() and "#[tokio::test]" not in f.read_text())
        yield key, source, screen["class"], "/" + screen["route"]


def layout_file(folder, ext):
    marker = {"ts": "MateuTest", "py": "def test_", "rs": "#[tokio::test]"}[ext]
    test, = (file for file in folder.glob("*." + ext) if marker in file.read_text())
    return test


def walk(obj):
    if isinstance(obj, dict):
        yield obj
        obj = list(obj.values())
    if isinstance(obj, list):
        for value in obj:
            yield from walk(value)


def verify(key, reply, language="python"):
    if key in screens:
        screen = screens[key]
        kind, samples = screen.get("kind", "Page"), screen["expect"]
        if language in ("typescript", "rust"):
            kind = screen.get("portKind", kind)
    else:
        kind, samples = expected[key]
    types = {x.get("type") for x in walk(reply)}
    present = any(x.get("kpis") for x in walk(reply)) if key == "kpis" else kind in types
    missing = [s for s in samples.split("|") if s not in str(reply)]
    if key in screens and screens[key].get("row") and screens[key]["row"] not in str(reply):
        missing.append(screens[key]["row"])
    if not present or missing:
        raise ValueError(f"{key} expected {kind}, got {types}, missing {missing}")
    if key == "return-state" and not any(x.get("guests") == 141 for x in walk(reply)):
        raise ValueError("Arrival did not change the guest count")
    if key == "fluent-handlers" and not any(x.get("tips") == 5 for x in walk(reply)):
        raise ValueError("Five did not update tips")
    if key == "state" and not any(x.get("count") == 1 for x in walk(reply)):
        raise ValueError("Arrive did not increment count")
    if key == "dialogs" and ("ConfirmDialog" not in types or "Keep as draft" not in str(reply)):
        raise ValueError("Publish did not offer to keep the draft")
    if key == "drawers" and ("Drawer" not in types or "Activity log" not in str(reply)):
        raise ValueError("Bottom drawer did not open the activity log")
    if key == "drawer" and "Drawer" not in types:
        raise ValueError("Show details did not open a drawer")
    if key == "branching" and not any(x.get("__step") == 3 for x in walk(reply)):
        raise ValueError("Store pickup did not skip the address")
    if key == "autosave" and not any(x.get("saves") == 1 for x in walk(reply)):
        raise ValueError("The save action did not update the count")
    print("PASS", key, flush=True)


def python():
    from mateu_ui.testing import MateuTest

    for key, file, name, route in examples("py"):
        screen = screens.get(key, {})
        if screen.get("sharedPages"):
            pages_file = ports / "behaviour/shell-variants/pages.py"
            shared = importlib.util.spec_from_file_location("hotel.pages", pages_file)
            pages = importlib.util.module_from_spec(shared)
            sys.modules["hotel.pages"] = pages
            shared.loader.exec_module(pages)
        spec = importlib.util.spec_from_file_location("hotel." + file.stem if screen.get("sharedPages") else file.stem, file)
        module = importlib.util.module_from_spec(spec)
        sys.modules[file.stem] = module
        spec.loader.exec_module(module)
        if screen.get("kind") == "App":
            server = MateuTest(module, pages) if screen.get("sharedPages") else MateuTest(module)
            verify(key, server.exchange({"route": screen.get("pythonRoute", route), "consumedRoute": ""}))
            continue
        if key == "app-shell":
            verify(key, MateuTest(module).exchange({"route": route, "consumedRoute": ""}))
            continue
        page = MateuTest(module if screen.get("module") else getattr(module, name)).open(route)
        result = [page.component, page.state]
        if key == "drag-rows":
            orders = MateuTest(module).open("/triage-orders")
            if "order" not in [node.get("dragType") for node in walk(orders.component)]:
                raise ValueError("Expected a draggable order listing")
            result.append(orders.component)
        if key == "embedded-orchestrators":
            address = MateuTest(module).open("/x/behaviour/embedded-orchestrators/address")
            result.extend([address.component, address.state])
        if key in ("close-with-result", "route-scopes"):
            page.run("addContact" if key == "close-with-result" else "next")
            result.extend([page.component, page.state])
        if key in ("return-state", "fluent-handlers"):
            page.run("arrival" if key == "return-state" else "five")
            result.append(page.state)
        if key == "hero-search":
            page.listing().search("monet")
        if screen.get("row"):
            result.append([row.values for row in page.listing().rows])
        if key in ("dialogs", "drawers"):
            page.button("Publish" if key == "dialogs" else "Bottom drawer").press()
            result.extend([page.component, page.state])
        if key in ("dialog", "drawer", "state"):
            page.button("Arrive" if key == "state" else "Show details").press()
            result.extend([page.component, page.state])
        if key in ("autosave", "branching"):
            page.run("save" if key == "autosave" else "next")
            result.append(page.state)
        verify(key, result)

    for folder in layouts:
        specs = demo / "src/main/resources/specs/ui"
        if folder.parent.name == "distributed":
            specs = folder / "specs/ui"
            if folder.name == "static-bundle":
                specs = demo / "remotes/static-remote/src/main/resources/specs/ui"
        os.environ["MATEU_SPECS_DIR"] = str(specs)
        for name, check in runpy.run_path(str(layout_file(folder, "py"))).items():
            if name.startswith("test_"):
                check()
                print("PASS", folder.name, flush=True)


def typescript(tmp):
    server = repo / "backend/typescript"
    modules = server / "node_modules"
    sdk = "@mateu-io/server"
    files = list(examples("ts"))
    tests = [layout_file(folder, "ts") for folder in layouts]
    config = {
        "extends": str(server / "tsconfig.json"),
        "compilerOptions": {
            "module": "ESNext", "moduleResolution": "Bundler",
            "rootDir": str(repo), "outDir": "./built", "declaration": False,
            "paths": {sdk: [str(server / "src/index.ts")],
                      sdk + "/testing": [str(server / "src/testing/index.ts")]},
            "typeRoots": [str(modules / "@types")],
        },
        "include": [str(server / "src/testing/index.ts"), *[str(f) for f in [item[1] for item in files] + tests]],
    }
    (tmp / "tsconfig.json").write_text(json.dumps(config))
    subprocess.run([modules / ".bin/tsc", "-p", tmp], check=True)
    (tmp / "package.json").write_text('{"type":"module"}')
    src = tmp / "built/backend/typescript/src"
    (src / "package.json").write_text(json.dumps({
        "type": "module", "exports": {".": "./index.js", "./testing": "./testing/index.js"}}))
    (src / "node_modules").symlink_to(modules)
    package = tmp / "node_modules" / sdk
    package.parent.mkdir(parents=True)
    package.symlink_to(src)

    def js(f):
        return "./built/" + str(f.relative_to(repo).with_suffix(".js"))

    (tmp / "cases.json").write_text(json.dumps({
        "pages": [[key, js(f), route, key == "app-shell" or screens.get(key, {}).get("kind") == "App", screens.get(key, {}).get("row")] for key, f, _, route in files],
        "tests": [js(f) for f in tests]}))
    (tmp / "open.mjs").write_text((demo / "e2e/open-ports.mjs").read_text())
    subprocess.run(["node", tmp / "open.mjs"], check=True)
    for key, *_ in files:
        verify(key, json.loads((tmp / (key + ".json")).read_text()), "typescript")


def rust(tmp):
    (tmp / "Cargo.toml").write_text(f"""
[package]
name = "explorer_probe"
version = "0.1.0"
edition = "2024"
[dependencies]
mateu = {{path = "{repo}/backend/rust/mateu", features = ["chrono"]}}
serde_json = "1"
chrono = "0.4"
tokio = {{version = "1", features = ["rt", "macros", "time"]}}
""")
    (tmp / "src").symlink_to(demo / "src")
    (tmp / "remotes").symlink_to(demo / "remotes")
    files = list(examples("rs"))
    code = ['use mateu::prelude::*;', 'use serde_json::json;']
    for i, (key, file, name, route) in enumerate(files):
        pages = f".page::<ex{i}::{name}>()"
        for view in screens.get(key, {}).get("views", []):
            pages += f".page::<ex{i}::{view}>()"
        if key == "route-params":
            pages += '.definitions("src/main/ports/behaviour/route-params/specs/rust")'
        if key == "app-shell":
            pages += f".page::<ex{i}::Collection>().page::<ex{i}::Visitors>()"
        code.append(f'''
#[path="{file}"] mod ex{i};
#[tokio::test]
async fn page_{i}() {{
    let ctx = RequestContext::default();
    let app = Mateu::new(){pages}.secret("test only").build().unwrap();
    let reply = app.answer(&json!({{"route":"{route}","consumedRoute":""}}), &ctx).await.unwrap();
''')
        actions = {"close-with-result": "addContact", "route-scopes": "next", "return-state": "arrival", "fluent-handlers": "five", "dialogs": "publish", "drawers": "bottomDrawer", "dialog": "showDetails", "drawer": "showDetails", "state": "arrive",
                   "autosave": "save", "branching": "next"}
        if key == "embedded-orchestrators":
            code.append('''
    let address = app.answer(&json!({"route":"/x/behaviour/embedded-orchestrators/address",
        "consumedRoute":""}), &ctx).await.unwrap();
    let reply = json!([reply,address]);
''')
        if screens.get(key, {}).get("row"):
            actions[key] = "search"
        if key in actions:
            action = actions[key]
            code.append(f'''
    let f = &reply["fragments"][0];
    let state = if f["state"].is_object() {{ &f["state"] }} else {{ &f["component"]["initialData"] }};
    let updated = app.answer(&json!({{"route":"{route}", "serverSideType":"{name}",
        "actionId":"{action}", "componentState":state}}), &ctx).await.unwrap();
    let reply = json!([reply,updated]);
''')
        code.append(f'std::fs::write("{tmp}/{key}.json", reply.to_string()).unwrap();\n}}')
    for i, folder in enumerate(layouts):
        if folder.name == "content-slots":
            code.append('''
#[tokio::test]
async fn slot_fallbacks() {
    let app = Mateu::new().definitions("src/main/ports/distributed/content-slots/specs/ui").build().unwrap();
    let reply = app.answer(&json!({"route":"/page","consumedRoute":""}), &RequestContext::default()).await.unwrap();
    let body = reply["fragments"][0]["component"].to_string();
    assert!(body.contains("No news today") && body.contains("the content service is slow today"));
}
''')
            continue
        file = layout_file(folder, "rs")
        code.append(f'#[path="{file}"] mod layout{i};')
    (tmp / "tests").mkdir()
    (tmp / "tests/screens.rs").write_text("\n".join(code))
    subprocess.run(["cargo", "test", "--offline", "--manifest-path", tmp / "Cargo.toml",
                    "-j1", "--test", "screens", "--", "--test-threads=1"], check=True)
    for key, *_ in files:
        verify(key, json.loads((tmp / (key + ".json")).read_text()), "rust")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="explorer-") as directory:
        for language in sys.argv[1:] or ["python", "typescript", "rust"]:
            if language == "python":
                python()
            else:
                {"typescript": typescript, "rust": rust}[language](Path(directory))
