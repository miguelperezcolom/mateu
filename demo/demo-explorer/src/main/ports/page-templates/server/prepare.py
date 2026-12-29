"""Stage the Explorer layouts and bind SDK view models under target/template-servers."""
from pathlib import Path
import re
import shutil

demo = Path(__file__).resolve().parents[5]
source = demo / "src/main/resources"
for sdk in ("python", "typescript", "dotnet", "rust"):
    destination = demo / "target/template-servers" / sdk
    layouts = Path("explorer/page-templates")
    shutil.copytree(source / "specs/ui" / layouts, destination / layouts, dirs_exist_ok=True)
    routes = ["type: Routes", "routes:"]
    for entry in sorted((source / "explorer/entries/page-templates").glob("*.yaml")):
        for route, layout, model in re.findall(
            r"  - \{route: ([^,]+), layout: ([^,}]+)(?:, viewModel: ([^}]+))?\}", entry.read_text()
        ):
            routes.extend([f"  - route: {route}", f"    layout: {layout}"])
            if model and sdk != "rust":
                name = model.split(".")[-1]
                if sdk == "python":
                    module = re.sub(r"(?<!^)([A-Z])", r"_\1", name).lower()
                    name = f"{module}.{name}"
                routes.append(f"    viewModel: {name}")
    (destination / "routes.yaml").write_text("\n".join(routes) + "\n")
    if sdk == "python":
        for module in (demo / "src/main/ports/page-templates").glob("*/*.py"):
            if "MateuTest" not in module.read_text() and module.name != "prepare.py":
                shutil.copyfile(module, destination.parent / module.name)
    if sdk == "rust":
        crate = destination.parent / "rust-src"
        crate.mkdir(exist_ok=True)
        for module in (demo / "src/main/ports/page-templates").glob("*/*.rs"):
            if "#[tokio::test]" not in module.read_text():
                shutil.copyfile(module, crate / module.name)
