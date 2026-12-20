"""``async def`` handlers. The sync handler is synchronous (the adapter runs it in its threadpool),
so a view's method written ``async def`` hands back a coroutine instead of its answer. It is run to
completion here — unawaited, the method never ran at all: the action answered an empty 200, and an
``async def save`` answered "Saved" having saved nothing."""

from __future__ import annotations

import inspect
from typing import Any


def awaited(value: Any) -> Any:
    """``value``, or what it resolves to when it is an awaitable (a coroutine, a Future, a Task)."""
    if not inspect.isawaitable(value):
        return value
    from .microfrontends import run_coroutine

    async def resolve() -> Any:
        return await value

    return run_coroutine(resolve)
