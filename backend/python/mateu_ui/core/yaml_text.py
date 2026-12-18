"""The one way the server reads a YAML definition: PyYAML's safe loader, mapping KEYS kept as text.

PyYAML implements YAML 1.1, where ``on``/``off``/``yes``/``no`` are booleans — also as mapping keys,
so an Element's ``on: {click: …}`` arrived keyed by ``True`` and was dropped. Java (Jackson) reads a
key as the text written (a key names a member); values keep the YAML 1.1 reading on both sides.
"""

from __future__ import annotations

from typing import Any

import yaml

_BOOL = "tag:yaml.org,2002:bool"


class _Loader(yaml.SafeLoader):
    def construct_mapping(self, node, deep=False):  # type: ignore[override]
        for i, (key_node, value_node) in enumerate(node.value):
            if isinstance(key_node, yaml.ScalarNode) and key_node.tag == _BOOL:
                node.value[i] = (
                    yaml.ScalarNode("tag:yaml.org,2002:str", key_node.value, key_node.start_mark,
                                    key_node.end_mark, key_node.style),
                    value_node,
                )
        return super().construct_mapping(node, deep=deep)


def safe_load(stream: Any) -> Any:
    """``yaml.safe_load`` whose mapping keys are always the text written (see the module doc)."""
    return yaml.load(stream, Loader=_Loader)  # noqa: S506 - a SafeLoader subclass
