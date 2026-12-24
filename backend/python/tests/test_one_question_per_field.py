"""Who may see or change a field is asked in one place: ``action_guard.may_read`` / ``may_write``, that count the
class AND its definition files. A marker read anywhere else counts the class alone."""

import pathlib
import re

import mateu_ui.core

CORE = pathlib.Path(mateu_ui.core.__file__).parent
MARKERS = re.compile(r"""(?:marker|has|get|markers_of)\(\s*(?:\w+\.)*(EyesOnly|ReadOnlyUnless|DisabledUnless)\b|"__mateu_read_only_unless__\"""")
#: Where a marker says something about a field besides whether THIS caller may see or change it.
ALLOWED = {
    # a field some caller may not see is never kept on a device nobody can take it back from
    "offline.py": ["if f.has(EyesOnly) or not handler.mapper._permitted(f):"],
}


def test_only_the_guard_reads_who_a_field_is_for():
    found = [
        f"{path.relative_to(CORE)}:{n}: {line.strip()}"
        for path in sorted(CORE.rglob("*.py"))
        if path.name != "action_guard.py"
        for n, line in enumerate(path.read_text().splitlines(), 1)
        if MARKERS.search(line) and line.strip() not in ALLOWED.get(path.name, [])
    ]
    assert found == [], "ask action_guard.may_read / may_write (or shown, left_open, left_enabled) instead"
