#!/usr/bin/env python3
"""What the tests of this repository answered and how much code they ran.

Reads the JUnit XML and the JaCoCo CSV files a build leaves behind and writes README.md, tests.svg
and coverage.svg. CI keeps them in the `test-report` branch, where the badges of the README point.

    python3 test-report.py <output directory> [--at <commit>]
"""
import argparse
import csv
import datetime
import os
import sys
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path

SKIP = {"node_modules", ".git", "test-classes", "classes", "archetype-resources"}


def files(root):
    for folder, names, found in os.walk(root):
        names[:] = sorted(n for n in names if n not in SKIP)
        for f in found:
            yield Path(folder, f)


def module_of(path, root):
    parts = path.relative_to(root).parts
    cut = next((i for i, p in enumerate(parts) if p in ("target", "build")), len(parts) - 1)
    return "/".join(parts[:cut]) or "."


def percent(covered, missed):
    total = covered + missed
    return None if total == 0 else 100 * covered / total


def shown(value):
    # rounded down: 99.96 % is not 100 %
    return "—" if value is None else f"{int(value * 10) / 10:.1f} %"


def badge(label, text, color):
    left, right = 10 + 7 * len(label), 10 + 7 * len(text)
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{left + right}" height="20" role="img" aria-label="{label}: {text}">'
        f'<title>{label}: {text}</title><clipPath id="r"><rect width="{left + right}" height="20" rx="3"/></clipPath>'
        f'<g clip-path="url(#r)"><rect width="{left}" height="20" fill="#555"/><rect x="{left}" width="{right}" height="20" fill="{color}"/></g>'
        f'<g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11">'
        f'<text x="{left / 2}" y="14">{label}</text><text x="{left + right / 2}" y="14">{text}</text></g></svg>\n'
    )


def main():
    args = argparse.ArgumentParser()
    args.add_argument("out")
    args.add_argument("--at", default="")
    args = args.parse_args()
    root = Path.cwd()

    tests = defaultdict(lambda: [0, 0, 0])  # run, failed, skipped
    code = defaultdict(lambda: [0, 0, 0, 0])  # lines covered, missed; branches covered, missed
    failed = []
    for f in files(root):
        if f.name.startswith("TEST-") and f.suffix == ".xml":
            module = module_of(f, root)
            for case in ET.parse(f).getroot().iter("testcase"):
                tests[module][0] += 1
                if case.find("failure") is not None or case.find("error") is not None:
                    tests[module][1] += 1
                    failed.append(f"{case.get('classname')} › {case.get('name')}")
                elif case.find("skipped") is not None:
                    tests[module][2] += 1
        elif f.name == "jacoco.csv" and f.parent.name == "jacoco":
            with open(f, encoding="utf-8", newline="") as rows:
                for row in csv.DictReader(rows):
                    for i, column in enumerate(("LINE_COVERED", "LINE_MISSED", "BRANCH_COVERED", "BRANCH_MISSED")):
                        code[module_of(f, root)][i] += int(row[column])
    if not tests:
        sys.exit("No test results found: run the tests first")

    run, bad, skipped = (sum(t[i] for t in tests.values()) for i in range(3))
    total = [sum(c[i] for c in code.values()) for i in range(4)]
    lines, branches = percent(*total[:2]), percent(*total[2:])

    when = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    md = ["# Test report", "", f"{when}{', commit ' + args.at if args.at else ''}. Written by CI; do not edit.", "",
          f"- **Tests:** {run}, {run - bad - skipped} passed, {bad} failed, {skipped} skipped",
          f"- **Lines run by them:** {shown(lines)}", f"- **Branches:** {shown(branches)}", "",
          "| Module | Tests | Failed | Skipped | Lines | Branches |", "|---|---:|---:|---:|---:|---:|"]
    for module in sorted(set(tests) | set(code)):
        t, c = tests.get(module, [0, 0, 0]), code.get(module, [0, 0, 0, 0])
        md.append(f"| {module} | {t[0]} | {t[1]} | {t[2]} | {shown(percent(*c[:2]))} | {shown(percent(*c[2:]))} |")
    if failed:
        md += ["", "## Failed", ""] + [f"- `{name.replace('`', chr(39))}`" for name in sorted(failed)]
    md += ["", "Each module counts only the code its own tests run. `—`: not measured.", ""]

    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    (out / "README.md").write_text("\n".join(md), encoding="utf-8")
    (out / "tests.svg").write_text(badge("tests", f"{bad} failed" if bad else f"{run - skipped} passed", "#c0392b" if bad else "#2e7d32"), encoding="utf-8")
    color = "#777" if lines is None else "#2e7d32" if lines >= 80 else "#a06a00" if lines >= 50 else "#c0392b"
    (out / "coverage.svg").write_text(badge("coverage", "unknown" if lines is None else f"{int(lines)} %", color), encoding="utf-8")
    print("\n".join(md[4:7]))


if __name__ == "__main__":
    main()
