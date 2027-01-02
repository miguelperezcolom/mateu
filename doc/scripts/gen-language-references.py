#!/usr/bin/env python3
"""Writes the reference of components and suppliers of Python, C#, TypeScript and Rust, from their sources.

    python3 doc/scripts/gen-language-references.py           # rewrite the pages
    python3 doc/scripts/gen-language-references.py --check   # exit 1 when one is stale (CI)

For each language: a page of the manual (doc/src/content/docs/<lang>-user-manual/components.md) and a compact one in
its skill (reference/components.md). Only the standard library: nothing is imported or built, the sources are read.
The one-line descriptions are the doc comments of each language and, where there is none, the Java one (the UIDL
catalogue); the values of the closed lists are the catalogue's too (generated from the Java enums).
"""
from __future__ import annotations

import ast
import json
import re
import sys
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BACKEND = ROOT / "backend"
CATALOG = {c["type"]: c for c in json.loads((BACKEND / "shared/uidl/uidl-catalog.json").read_text())["components"]}
BASE = {"id", "style", "css_classes", "cssClasses", "CssClasses", "Id", "Style", "slot"}


@dataclass
class Member:
    name: str
    type: str = ""
    default: str | None = None  # None: nothing to say


@dataclass
class Entry:
    name: str
    doc: str = ""
    members: list[Member] = field(default_factory=list)


def one_line(text: str, limit: int = 0) -> str:
    text = re.sub(r":\w+:`~?([^`]*)`", r"\1", text or "")
    text = re.sub(r'<(?:see|paramref)\s+(?:cref|name|langword)="([^"]*)"\s*/>', r"\1", text)
    text = re.sub(r"\{@(?:link|code)\s+([^}]*)\}", r"\1", text)
    text = re.sub(r"</?\w+[^>]*>", "", text).replace("``", "`").replace("&lt;", "<").replace("&gt;", ">")
    text = " ".join(text.split())
    # what is said about the Java twin is of no use to whoever writes this language
    text = re.sub(r"\s*\((?:the [^()]*analogue|mirrors|Mirrors|Java's|the analogue)[^()]*(?:\([^()]*\)[^()]*)*\)", "", text)
    first = re.split(r"(?<=[.!?])\s+(?=[A-Z`])", text)[0]
    first = re.sub(r"(?<!e\.g)(?<!i\.e)\.$", "", first).strip()
    if limit and len(first) > limit:
        first = first[:limit].rsplit(" ", 1)[0].rstrip(",;:—-") + "…"
    if first.count("`") % 2:
        first += "`"
    return first


def closed(component: str, member: str) -> str | None:
    """The values Java's enum allows for this attribute of the component, if it is one of a closed list."""
    wanted = member.replace("_", "").lower()
    for a in CATALOG.get(component, {}).get("attributes", []):
        if a["name"].lower() == wanted and " | " in str(a["type"]):
            return str(a["type"]).replace("list of ", "").replace(" | ", "|")
    return None


def described(entry: Entry) -> str:
    return entry.doc or CATALOG.get(entry.name, {}).get("description", "")


# ── Python ──────────────────────────────────────────────────────────────────

def python_reference():
    classes: dict[str, ast.ClassDef] = {}
    sources: dict[str, list[str]] = {}
    for path in sorted((BACKEND / "python/mateu_ui/uidl").glob("*.py")):
        text = path.read_text()
        for node in ast.parse(text).body:
            if isinstance(node, ast.ClassDef) and not node.name.startswith("_"):
                # a field marker may have the name of a component (Text): the component is the one meant here
                held = classes.get(node.name)
                if held and any(ast.unparse(b) == "Component" for b in held.bases):
                    continue
                classes[node.name] = node
                sources[node.name] = text.splitlines()

    def bases(name):
        node = classes.get(name)
        for base in node.bases if node else []:
            base_name = ast.unparse(base).split("[")[0].split(".")[-1]
            yield base_name
            yield from bases(base_name)

    def members(name) -> list[Member]:
        out: dict[str, Member] = {}
        for base in reversed([name, *bases(name)]):
            node = classes.get(base)
            for item in node.body if node else []:
                if not isinstance(item, ast.AnnAssign) or not isinstance(item.target, ast.Name):
                    continue
                key = item.target.id
                annotation = ast.unparse(item.annotation).strip("'\"")
                if key.startswith("_") or annotation.startswith("ClassVar"):
                    continue
                default = None if item.value is None else ast.unparse(item.value)
                if default and default.startswith("field("):
                    default = "[]" if "list" in default else "{}" if "dict" in default else None
                out[key] = Member(key, annotation.replace(" | None", "?"), default)
        return list(out.values())

    def entry(name):
        return Entry(name, ast.get_docstring(classes[name]) or "", members(name))

    components = [entry(n) for n in classes if "Component" in set(bases(n))]
    wanted = set()
    for c in components:
        text = (ast.get_docstring(classes[c.name]) or "") + " ".join(m.type for m in c.members)
        wanted |= set(re.findall(r"\b([A-Z]\w+)\b", text))
    wanted |= {"PageResult", "Option", "OptionItem"}
    component_names = {c.name for c in components}
    data = [entry(n) for n in sorted(wanted) if n in classes and n not in component_names and members(n)]

    suppliers = []
    for name, node in classes.items():
        if not name.endswith("Supplier"):
            continue
        methods = []
        for item in node.body:
            if isinstance(item, (ast.FunctionDef, ast.AsyncFunctionDef)) and not item.name.startswith("_"):
                args = ", ".join(a.arg for a in item.args.args[1:])
                returns = f" -> {ast.unparse(item.returns).strip(chr(39))}" if item.returns else ""
                methods.append(Member(f"{item.name}({args}){returns}"))
        suppliers.append(Entry(name, ast.get_docstring(node) or "", methods))

    enums = []
    for name, node in classes.items():
        if "Enum" in set(bases(name)):
            values = [t.id for i in node.body if isinstance(i, ast.Assign) for t in i.targets if isinstance(t, ast.Name)]
            enums.append(Entry(name, ast.get_docstring(node) or "", [Member(v) for v in values if not v.startswith("_")]))
    return components, data, suppliers, enums


# ── TypeScript ──────────────────────────────────────────────────────────────

def braced(text: str, start: int) -> int:
    """The index after the brace that closes the one at ``start``."""
    depth = 0
    pairs = {"{": "}", "(": ")", "[": "]"}
    for i in range(start, len(text)):
        if text[i] == text[start]:
            depth += 1
        elif text[i] == pairs[text[start]]:
            depth -= 1
            if not depth:
                return i + 1
    return len(text)


def split_top(text: str, separators: str) -> list[str]:
    out, depth, current, i = [], 0, "", 0
    while i < len(text):
        c = text[i]
        if text.startswith(("/*", "//"), i):
            end = text.find("*/", i) + 2 if text[i + 1] == "*" else text.find("\n", i)
            end = len(text) if end < i else end
            current += text[i:end]
            i = end
            continue
        if c in "{([<":
            depth += 1
        elif c in "})]" or (c == ">" and text[i - 1] not in "=-"):
            depth -= 1
        if c in separators and depth == 0:
            out.append(current)
            current = ""
        else:
            current += c
        i += 1
    out.append(current)
    return out


def without_comments(text: str) -> str:
    return re.sub(r"/\*.*?\*/|//[^\n]*", "", text, flags=re.S).strip()


def ts_members(body: str) -> list[Member]:
    out = []
    for part in split_top(body, ";,\n"):
        part = without_comments(part)
        match = re.match(r"(?:readonly |declare )?(\w+)\??\s*:\s*(.+)", part, re.S)
        if match:
            out.append(Member(match[1], " ".join(match[2].split())))
    return out


def comment_before(text: str, at: int) -> str:
    match = re.search(r"/\*\*((?:(?!\*/).)*)\*/\s*$", text[:at], re.S)
    return re.sub(r"^\s*\*\s?", "", match[1], flags=re.M) if match else ""


def typescript_reference():
    files = sorted((BACKEND / "typescript/src/uidl").glob("*.ts"))
    interfaces: dict[str, tuple[str, str, list[str]]] = {}  # name -> (doc, body, extends)
    fluents = []
    for path in files:
        text = path.read_text()
        for m in re.finditer(r"^export (?:abstract )?(?:interface|class) (\w+)(?:<[^>]*>)?([^{\n]*)\{", text, re.M):
            body = text[m.end() - 1 : braced(text, m.end() - 1)][1:-1]
            extends = re.findall(r"\b([A-Z]\w+)", m[2].split("implements")[0])
            interfaces[m[1]] = (comment_before(text, m.start()), body, extends)
        for m in re.finditer(r"^export const (\w+) = fluent<", text, re.M):
            depth, i = 1, m.end()
            while depth and i < len(text):
                depth += {"<": 1, ">": 0 if text[i - 1] == "=" else -1}.get(text[i], 0)
                i += 1
            fluents.append((m[1], text[m.end() : i - 1], comment_before(text, m.start())))

    def props(expression: str) -> list[Member]:
        out: list[Member] = []
        for part in split_top(expression, "&"):
            part = part.strip()
            if part.startswith("{"):
                out += ts_members(part[1:-1])
            elif part in interfaces and part != "ComponentProps":
                doc, body, extends = interfaces[part]
                for parent in extends:
                    out += props(parent)
                out += ts_members(body)
        return out

    components = [Entry(name, doc, props(expr)) for name, expr, doc in fluents]
    names = {c.name for c in components}
    used = {w for c in components for m in c.members for w in re.findall(r"\b([A-Z]\w+)", m.type)}
    data = [
        Entry(n, interfaces[n][0], props(n))
        for n in sorted(used)
        if n in interfaces and n not in names and n not in ("Component", "ComponentProps") and props(n)
    ]
    suppliers = []
    for name, (doc, body, _) in interfaces.items():
        if name.endswith("Supplier"):
            methods = [" ".join(without_comments(p).split()) for p in split_top(body, ";")]
            suppliers.append(Entry(name, doc, [Member(x) for x in methods if "(" in x]))
    return components, data, suppliers, []


# ── Rust ────────────────────────────────────────────────────────────────────

def snake(name: str) -> str:
    return re.sub(r"(?<=[a-z0-9])(?=[A-Z])", "_", name).lower()


def rust_reference():
    src = BACKEND / "rust/mateu/src"
    text = (src / "component.rs").read_text()
    start = text.index("\ncomponents! {") + len("\ncomponents! ")
    block = text[start + 1 : braced(text, start) - 1]
    components = []
    pattern = re.compile(r"((?:[ \t]*///[^\n]*\n)*)[ \t]*(\w+)\(([^)]*)\)\s*\{([^}]*)\}")
    for m in pattern.finditer(block):
        members = []
        for part in m[3].split(","):
            if ":" in part:
                name, type_ = part.split(":", 1)
                members.append(Member(name.strip().removeprefix("r#"), type_.strip(), "new"))
        for part in split_top(m[4], ","):
            if ":" in part:
                name, type_ = part.split(":", 1)
                members.append(Member(name.strip().removeprefix("r#"), type_.strip()))
        components.append(Entry(m[2], re.sub(r"^\s*///\s?", "", m[1], flags=re.M), members))

    # the structs written by hand: PlanningBlock, FoldoutPanel, MessageListItem…
    data = []
    for m in re.finditer(r"((?:^///[^\n]*\n)*)(?:^#\[[^\n]*\n)*^pub (?:struct|enum) (\w+)", text, re.M):
        name = m[2]
        if name == "Component":
            continue
        methods = []
        for impl in re.finditer(rf"^impl {name} \{{", text, re.M):
            body = text[impl.end() - 1 : braced(text, impl.end() - 1)]
            for f in re.finditer(r"pub fn (\w+)\(([^{]*?)\)\s*->", body):
                args = [p for p in split_top(f[2], ",") if p.strip() and "self" not in p]
                methods.append(Member(f"{f[1]}({', '.join(a.split(':')[0].strip() for a in args)})"))
        data.append(Entry(name, re.sub(r"^///\s?", "", m[1], flags=re.M), methods))

    wire = (src / "wire/generated.rs").read_text()
    names = {c.name for c in components}
    for m in re.finditer(r'wire_object! \{ (\w+)Dto "(\w+)" \{(.*?)\n\} \}', wire, re.S):
        if m[2] not in CATALOG or m[2] in names:
            continue
        members = []
        for f in re.finditer(r'(\w+) "\w+": ([^\n]+),', m[3]):
            type_ = f[2].replace("Box<", "").replace("Dto", "")
            if type_.endswith(">") and "<" not in type_:
                type_ = type_[:-1]
            if f[1] not in ("type",):
                members.append(Member(f[1].removeprefix("r#"), type_))
        components.append(Entry(f"wire::{m[1]}Dto", CATALOG[m[2]].get("description", ""), members))

    hooks = (src / "hooks.rs").read_text()
    suppliers = []
    for m in re.finditer(r"((?:^///[^\n]*\n)*)^pub trait (\w+)[^{]*\{", hooks, re.M):
        body = hooks[m.end() - 1 : braced(hooks, m.end() - 1)]
        methods = []
        for f in re.finditer(r"((?:^    ///[^\n]*\n)*)^    fn (\w+)\(&(?:mut )?self(?:, )?([^{;]*?)\)(?: -> ([^{;]+?))?\s*[{;]", body, re.M):
            returns = f" -> {f[4].strip()}" if f[4] else ""
            args = ", ".join(a.split(":")[0].strip().lstrip("_") for a in split_top(f[3], ",") if a.strip())
            methods.append(Member(f"{f[2]}({args}){returns}", one_line(re.sub(r"^\s*///\s?", "", f[1], flags=re.M), 90)))
        suppliers.append(Entry(m[2], re.sub(r"^///\s?", "", m[1], flags=re.M), methods))
    return components, data, suppliers, []


# ── C# ──────────────────────────────────────────────────────────────────────

def xml_doc(block: str) -> str:
    text = re.sub(r"^\s*///\s?", "", block, flags=re.M)
    match = re.search(r"<summary>(.*?)</summary>", text, re.S)
    return match[1] if match else ""


def cs_params(text: str) -> list[Member]:
    out = []
    for part in split_top(text, ","):
        part = without_comments(re.sub(r"^\s*\[[^\]]*\]", "", part.strip()))
        match = re.match(r"(?:\[[^\]]*\]\s*)*(?:params )?(.+?)\s+(\w+)\s*(?:=\s*(.+))?$", " ".join(part.split()))
        if match:
            out.append(Member(match[2], match[1], match[3]))
    return out


def csharp_reference():
    records: dict[str, tuple[str, list[Member], list[str]]] = {}
    suppliers, enums = [], []
    for path in sorted((BACKEND / "dotnet/src/Mateu.Uidl").glob("*.cs")):
        text = path.read_text()
        doc = r"((?:^[ \t]*///[^\n]*\n)*)(?:^[ \t]*\[[^\n]*\]\n)*"
        for m in re.finditer(doc + r"^[ \t]*public (?:sealed |abstract )?(?:partial )?record (?:class )?(\w+)(?:<[^>\n]*>)?", text, re.M):
            i, members, parents = m.end(), [], []
            if text[i : i + 1] == "(":
                end = braced(text, i)
                members = cs_params(without_comments(text[i + 1 : end - 1]))
                i = end
            rest = re.match(r"\s*(?::\s*([^{;]+))?", text[i:])
            if rest and rest[1]:
                parents = re.findall(r"\b([A-Z]\w+)", re.sub(r"\([^)]*\)", "", rest[1]))
            i += rest.end() if rest else 0
            if text[i : i + 1] == "{":
                body = text[i + 1 : braced(text, i) - 1]
                for p in re.finditer(r"^    public (?:required )?(?!static |const |override )([\w<>\[\]?,. ]+?) (\w+) \{ get; (?:init|set); \}(?: = ([^;]+);)?", body, re.M):
                    members.append(Member(p[2], p[1], p[3]))
            records[m[2]] = (xml_doc(m[1]), members, parents)
        for m in re.finditer(doc + r"^[ \t]*public interface (I\w*(?:Supplier|Handler)|IHydratable)(?:<[^>\n]*>)?[^{;]*\{", text, re.M):
            body = without_comments(text[m.end() - 1 : braced(text, m.end() - 1)][1:-1])
            methods = [" ".join(x.split()) for x in re.findall(r"^\s*((?!static)[\w<>\[\]?,. ()]+? \w+(?:<\w+>)?\([^)]*\))\s*(?:;|=>|\{)", body, re.M)]
            methods += [f"{t} {n} {{ get; }}" for t, n in re.findall(r"^\s*([\w<>\[\]?,.]+) (\w+) \{ get;", body, re.M)]
            suppliers.append(Entry(m[2], xml_doc(m[1]), [Member(x) for x in methods]))
        for m in re.finditer(doc + r"^[ \t]*public enum (\w+)\s*\{([^}]*)\}", text, re.M):
            values = [v.split("=")[0].strip() for v in without_comments(m[3]).split(",")]
            enums.append(Entry(m[2], xml_doc(m[1]), [Member(v) for v in values if v]))

    def parents(name):
        for p in records.get(name, ("", [], []))[2]:
            yield p
            yield from parents(p)

    def members(name):
        out = {}
        for p in reversed([name, *parents(name)]):
            for m in records.get(p, ("", [], []))[1]:
                out[m.name] = m
        return list(out.values())

    components = [
        Entry(n, records[n][0], members(n))
        for n in records
        if n != "ComponentBase" and {"IComponent", "ComponentBase"} & set(parents(n))
    ]
    names = {c.name for c in components}
    used = {w for c in components for m in c.members for w in re.findall(r"\b([A-Z]\w+)", m.type)}
    data = [Entry(n, records[n][0], members(n)) for n in sorted(used) if n in records and n not in names]
    return components, data, suppliers, enums


# ── writing ─────────────────────────────────────────────────────────────────

LANGUAGES = {
    "python": ("Python", "mateu-python", python_reference,
               "Every component takes keywords (`Code(code=…, line_numbers=True)`) and also `id`, `style` and `css_classes`. "
               "Components are in `mateu_ui.uidl.components` unless imported from `mateu_ui.uidl`; `?` means `None` is allowed and is the default."),
    "typescript": ("TypeScript", "mateu-typescript", typescript_reference,
                   "Every component is built as `new Name({ member: value })` and also takes `id`, `style`, `cssClasses`, `slot` and `children`. "
                   "All members are optional."),
    "rust": ("Rust", "mateu-rust", rust_reference,
             "`Name::new(…)` takes the members marked `new`, the rest are builder methods; all also have `id`, `style`, `css_classes`, `slot` and `child`. "
             "A `wire::XDto` is a component too: `Component::from(wire::MeterDto::new().value(3.0))`."),
    "csharp": ("C#", "mateu-dotnet", csharp_reference,
               "Records of `Mateu.Uidl`: positional parameters and `init` properties, plus `Id`, `Style` and `CssClasses`. "
               "Read from the sources of `backend/dotnet/src/Mateu.Uidl` (not from a compiled assembly)."),
}


# The skills of these two are read whole by an agent, and with the descriptions they were ~10k tokens each: they
# keep names, types and closed lists, write the types short, and say what a thing does only where the name cannot.
TERSE = {"python", "csharp"}
UNCLEAR = {"ComponentRef", "ContentSlot", "CustomComponent", "Element", "EmbeddedView", "DropZone"}


def short_type(type_: str) -> str:
    type_ = type_.replace("Mateu.Dtos.", "")
    type_ = re.sub(r"IReadOnlyDictionary<[^<>]*>|Dictionary<[^<>]*>|dict\[[^\[\]]*\]", "dict", type_)
    while True:
        shorter = re.sub(r"tuple\[([^\[\]]+(?:\[\])?), \.\.\.\]|(?:IReadOnlyList|IEnumerable|List|list)[<\[]([^<>\[\]]+(?:\[\])?)[>\]]",
                         lambda m: f"{m[1] or m[2]}[]", type_)
        if shorter == type_:
            return type_
        type_ = shorter


def member_text(component: str, m: Member, compact: bool, terse: bool = False) -> str:
    values = closed(component.removeprefix("wire::").removesuffix("Dto"), m.name)
    type_ = values or m.type
    if compact:
        if not values:
            type_ = "" if type_.rstrip("?") in ("str", "string", "String") else type_
    if terse and not values:
        type_ = short_type(type_)
    out = m.name + (f":{type_}" if type_ and compact else f": {type_}" if type_ else "")
    if m.default == "new":
        out += " (new)"
    elif m.default not in (None, "None", "null") and not (compact and m.default in ('""', "()", "[]", "False", "false", "0", "default")) \
            and not (terse and m.default in ("{}", "[]") or terse and m.default.startswith("new ")):
        default = re.sub(r"^[A-Z]\w+\.(\w+)$", r"\1", m.default) if terse else m.default  # the type says the enum
        out += f"={default}" if compact else f" = {default}"
    return out


def cell(text: str) -> str:
    return text.replace("|", "\\|")


def render(language: str, compact: bool, parts) -> str:
    title, _, _, note = LANGUAGES[language]
    components, data, suppliers, enums = parts
    terse = compact and language in TERSE
    generated = "<!-- GENERATED by doc/scripts/gen-language-references.py: do not edit -->"
    out = []
    if compact:
        if terse:  # where it was read from is of no use to whoever writes the code
            note = note.split(" Read from the sources")[0]
        out += [generated, f"# {title}: components and suppliers", "", note,
                "`a|b` is a closed list of values; a member with no type is a string."
                + (f" `X[]` is a list of X. What each one does: `{language}-user-manual/components` on mateu.io." if terse else ""), ""]
    else:
        out += ["---", f'title: "{title}: components and suppliers"',
                f'description: "Every fluent component and supplier interface of the {title} backend, with names, types and defaults."',
                "---", "", generated, "", note, "",
                "`a \\| b` is a closed list of values (the same in every backend).", ""]

    def block(heading, entries, suppliers_too=False):
        if not entries:
            return
        out.extend([f"## {heading}", ""])
        for e in sorted(entries, key=lambda x: x.name):
            shown = [m for m in e.members if m.name not in BASE]
            if suppliers_too:
                texts = [short_type(m.name) if terse else m.name for m in shown]
            else:
                texts = [member_text(e.name, m, compact, terse) for m in shown]
            doc = one_line(described(e), 70 if compact else 0)
            if terse:
                listed = re.search(r"\w+(?:\|\w+)+", one_line(described(e)))  # a closed list the text gives
                doc = one_line(described(e), 24) if e.name in UNCLEAR else listed[0] if listed else ""
            if compact:
                line = f"- **{e.name}**({', '.join(texts)})" if not suppliers_too else f"- **{e.name}** `{'; '.join(texts)}`"
                out.append(line + (f" — {doc}" if doc else ""))
            else:
                out.extend([f"### {e.name}", ""])
                if doc:
                    out.extend([doc.replace("<", "&lt;").replace("{", "\\{") if "`" not in doc else doc, ""])
                if texts:
                    out.extend([f"- `{t}`" + (f": {m.type}" if suppliers_too and m.type else "") for t, m in zip(texts, shown)] + [""])
        if compact:
            out.append("")

    block("Components", components)
    block("Values components take", data)
    block("Supplier interfaces (implement on the view)" if language != "rust" else "Page hooks (`impl Page for …`)", suppliers, True)
    block("Enums", enums)
    return "\n".join(out).rstrip() + "\n"


def main() -> int:
    check = "--check" in sys.argv
    stale = []
    for language, (_, skill, reference, _note) in LANGUAGES.items():
        parts = reference()
        targets = {
            ROOT / f"doc/src/content/docs/{language}-user-manual/components.md": render(language, False, parts),
            ROOT / f"ai/claude-plugin/mateu/skills/{skill}/reference/components.md": render(language, True, parts),
        }
        for path, text in targets.items():
            if check:
                if not path.exists() or path.read_text() != text:
                    stale.append(str(path.relative_to(ROOT)))
            else:
                path.write_text(text)
                print(f"{path.relative_to(ROOT)}: {len(text) // 4} tokens")
    if stale:
        print("Stale, run `python3 doc/scripts/gen-language-references.py`:\n  " + "\n  ".join(stale))
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
