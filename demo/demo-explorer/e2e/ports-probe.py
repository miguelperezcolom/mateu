"""Open the component examples on real Mateu servers and exercise the layout tests."""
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
layouts = sorted(f.parent for f in ports.glob("*/*/*.java") if "MateuTest" in f.read_text())


def examples(ext):
    for key in expected:
        if key == "content-slot" and ext == "rs":
            continue
        entry = (demo / f"src/main/resources/explorer/entries/components/{key}.yaml").read_text()

        def file(suffix):
            return demo / re.search(r"path: (src/main/ports/[^ }]+\." + suffix + r")\b", entry)[1]

        route = "/booking" if key == "form" else "/" + file("ts").stem
        yield key, file(ext), file("cs").stem, route


def walk(obj):
    if isinstance(obj, dict):
        yield obj
        obj = list(obj.values())
    if isinstance(obj, list):
        for value in obj:
            yield from walk(value)


def verify(key, reply):
    kind, samples = expected[key]
    types = {x.get("type") for x in walk(reply)}
    present = any(x.get("kpis") for x in walk(reply)) if key == "kpis" else kind in types
    missing = [s for s in samples.split("|") if s not in str(reply)]
    if not present or missing:
        raise ValueError(f"{key} expected {kind}, got {types}, missing {missing}")
    if key == "state" and not any(x.get("count") == 1 for x in walk(reply)):
        raise ValueError("Arrive did not increment count")
    if key == "drawer" and "Drawer" not in types:
        raise ValueError("Show details did not open a drawer")
    print("PASS", key, flush=True)


def python():
    from mateu_ui.testing import MateuTest

    for key, file, name, route in examples("py"):
        spec = importlib.util.spec_from_file_location(file.stem, file)
        module = importlib.util.module_from_spec(spec)
        sys.modules[file.stem] = module
        spec.loader.exec_module(module)
        if key == "app-shell":
            verify(key, MateuTest(module).exchange({"route": route, "consumedRoute": ""}))
            continue
        page = MateuTest(getattr(module, name)).open(route)
        result = [page.component, page.state]
        if key in ("dialog", "drawer", "state"):
            page.button("Arrive" if key == "state" else "Show details").press()
            result.extend([page.component, page.state])
        verify(key, result)

    for folder in layouts:
        specs = demo / "src/main/resources/specs/ui"
        if folder.parent.name == "distributed":
            specs = folder / "specs/ui"
            if folder.name == "static-bundle":
                specs = demo / "remotes/static-remote/src/main/resources/specs/ui"
        os.environ["MATEU_SPECS_DIR"] = str(specs)
        for name, check in runpy.run_path(str(next(folder.glob("*.py")))).items():
            if name.startswith("test_"):
                check()
                print("PASS", folder.name, flush=True)


def typescript(tmp):
    server = repo / "backend/typescript"
    modules = server / "node_modules"
    sdk = "@mateu-io/server"
    files = list(examples("ts"))
    tests = [next(folder.glob("*.ts")) for folder in layouts]
    config = {
        "extends": str(server / "tsconfig.json"),
        "compilerOptions": {
            "module": "ESNext", "moduleResolution": "Bundler",
            "rootDir": str(repo), "outDir": "./built", "declaration": False,
            "paths": {sdk: [str(server / "src/index.ts")],
                      sdk + "/testing": [str(server / "src/testing/index.ts")]},
            "typeRoots": [str(modules / "@types")],
        },
        "include": [str(f) for f in [item[1] for item in files] + tests],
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
        "pages": [[key, js(f), route] for key, f, _, route in files],
        "tests": [js(f) for f in tests]}))
    (tmp / "open.mjs").write_text((demo / "e2e/open-ports.mjs").read_text())
    subprocess.run(["node", tmp / "open.mjs"], check=True)
    for key, *_ in files:
        verify(key, json.loads((tmp / (key + ".json")).read_text()))


def rust(tmp):
    (tmp / "Cargo.toml").write_text(f"""
[package]
name = "explorer_probe"
version = "0.1.0"
edition = "2024"
[dependencies]
mateu = {{path = "{repo}/backend/rust/mateu"}}
serde_json = "1"
chrono = "0.4"
tokio = {{version = "1", features = ["rt", "macros"]}}
""")
    (tmp / "src").symlink_to(demo / "src")
    (tmp / "remotes").symlink_to(demo / "remotes")
    files = list(examples("rs"))
    code = ['use mateu::prelude::*;', 'use serde_json::json;']
    for i, (key, file, name, route) in enumerate(files):
        pages = f".page::<ex{i}::{name}>()"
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
        if key in ("dialog", "drawer", "state"):
            action = "arrive" if key == "state" else "showDetails"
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
            continue
        file = next(folder.glob("*.rs"))
        code.append(f'#[path="{file}"] mod layout{i};')
    (tmp / "tests").mkdir()
    (tmp / "tests/screens.rs").write_text("\n".join(code))
    subprocess.run(["cargo", "test", "--offline", "--manifest-path", tmp / "Cargo.toml",
                    "-j1", "--test", "screens", "--", "--test-threads=1"], check=True)
    for key, *_ in files:
        verify(key, json.loads((tmp / (key + ".json")).read_text()))


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="explorer-") as directory:
        for language in sys.argv[1:] or ["python", "typescript", "rust"]:
            if language == "python":
                python()
            else:
                {"typescript": typescript, "rust": rust}[language](Path(directory))
