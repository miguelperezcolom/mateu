"""Check template metadata, view state and actions on a running museum template server."""
import argparse
import json
from pathlib import Path
import re
from urllib.request import Request, urlopen

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--layouts-only", action="store_true")
parser.add_argument("--separate-models", action="store_true")
parser.add_argument("--url", default="http://127.0.0.1:8594")
args = parser.parse_args()


def sync(route, **extra):
    body = {"route": "/" + route, "consumedRoute": "", "componentState": {}, **extra}
    request = Request(args.url + "/mateu/v3/sync/" + route, json.dumps(body).encode(),
                      {"Content-Type": "application/json"})
    with urlopen(request, timeout=15) as result:
        return json.load(result)


def templates(node):
    if isinstance(node, dict):
        template = node.get("metadata", {}).get("template")
        if isinstance(template, dict):
            yield template.get("type")
        node = list(node.values())
    if isinstance(node, list):
        for child in node:
            yield from templates(child)


samples = {"monet": ("name", "Claude Monet"), "item-overview-page": ("title", "Water Lilies"),
           "general-overview-page": ("city", "Copenhagen")}
actions = {
    "advanced-create-edit-page": ("save", {"title": "Water Lilies", "artist": "Claude Monet"},
                                  "Saved “Water Lilies” by Claude Monet"),
    "guided-process-page": ("send", {"artwork": "Water Lilies", "borrower": "SMK"},
                            "Loan of “Water Lilies” to SMK requested"),
}
entries = Path(__file__).resolve().parents[1] / "src/main/resources/explorer/entries/page-templates"
checked = 0
for entry in sorted(entries.glob("*.yaml")):
    content = entry.read_text()
    expected = re.search(r"template:(\w+)", content)[1]
    for pattern in re.findall(r"  - \{route: ([^,]+),", content):
        route = pattern.replace(":id", "monet")
        key = route.split("/")[-1]
        fragment = sync(route)["fragments"][0]
        assert expected in templates(fragment["component"]), route
        if args.separate_models and (key in samples or key in actions):
            route = route.replace("x/page-templates/", "models/")
            fragment = sync(route)["fragments"][0]
            assert "FormField" in str(fragment["component"]), route
        if not args.layouts_only and key in samples:
            field, value = samples[key]
            assert fragment["state"][field] == value, route
        if not args.layouts_only and key in actions:
            action, state, message = actions[key]
            reply = sync(route, serverSideType=fragment["component"]["serverSideType"],
                         actionId=action, componentState=state)
            assert message in [item["text"] for item in reply["messages"]], route
        print("PASS", route)
        checked += 1
assert checked == 13, checked
