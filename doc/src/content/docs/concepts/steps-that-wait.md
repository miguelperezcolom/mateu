---
title: "Steps that wait"
description: "A flow that runs a server action, waits for it to end, and goes on with onSuccess or onError; a step that runs only when a condition holds."
---

:::tip[Part of the map]
This page covers one part of [actions](/concepts/action-catalogue/), one of the
[building blocks of a Mateu UI](/concepts/building-blocks/). New in Mateu 3.4.
:::

A flow (`steps:`) runs in the browser, one step after another. Until 3.5 a `RunAction` step sent its
action and the flow went on at once. A flow can now **wait** for the action:

- **`onSuccess`** and **`onError`** on a `RunAction` say what follows when the action ends;
- **`when:`** on any step makes it run only if a condition holds, read when the step's turn comes,
  so it sees the state the previous action left.

## Save, then go on

```yaml
# specs/ui/order.yaml (the page's actions:)
actions:
  - id: saveAndContinue
    steps:
      - type: RunAction
        actionId: save
        onSuccess:
          - type: MarkClean
          - type: Navigate
            route: orders/${state.id}/lines
            when: state.pendingLines > 0
          - type: Navigate
            route: orders
            when: state.pendingLines == 0
        onError:
          - type: Emit
            event: saveFailed
```

The same in Java, on a fluent `Action`:

```java
Action.builder()
    .id("saveAndContinue")
    .steps(List.of(
        new Step.RunAction("save")
            .withOnSuccess(
                new Step.MarkClean(),
                new Step.Navigate("orders/${state.id}/lines").when("state.pendingLines > 0"),
                new Step.Navigate("orders").when("state.pendingLines == 0"))
            .withOnError(new Step.Emit("saveFailed"))))
    .build();
```

In Python, `RunAction("save", on_success=(...), on_error=(...))`, and `when=` on any step. In C#,
`new RunAction("save") { OnSuccess = [...], OnError = [...] }`, and `When = "..."` on any step. In
TypeScript and YAML files, the keys are `onSuccess`, `onError` and `when`.

## How an action ends

| The action… | The flow |
|---|---|
| answered without an error message | runs `onSuccess`, then the steps after it |
| failed: a refused check (validation, rows to select), a failed request, or an answer or stream carrying any error message | runs `onError`, and stops there |
| was cancelled: a declined confirmation or step-up, a second click while it runs, the page left or the view closed | runs neither, and stops |

Without `onError`, a failed action still stops the flow: what came after it assumed it worked. A
`Navigate` ends the flow, because the page it was on is gone.

The button that started the flow stays busy until the flow ends, and a second click does nothing.

## Conditions

`when:` is the browser's expression language, the one `visibleWhen:` uses, with `state`, `data`,
`appState`, `appData`, `route` and the action's parameters. Two rules differ:

- **A value that is not there makes the condition unknown, and the step is skipped** (with a console
  note). `state.total > 0` with no `total` is not `false`: the step does not run either way, but the
  condition does not pretend to know. Guard a value that may be missing with `??`
  (`(state.total ?? 0) > 0`), `?.`, or a comparison with `null`.
- **Only these calls are allowed:** `includes`, `startsWith`, `endsWith`, `toLowerCase`, `toUpperCase`,
  `trim`, and `Math.abs`, `min`, `max`, `round`, `floor`, `ceil`. Any other call, or a function such as
  `items.filter(i => i.open)`, makes the condition unknown. Put that logic in the server action and
  read its result from the state.

The authoring validator (the MCP `validate` tool, in every backend) warns about both, and about a
menu flow that reads `state` or `data`.

:::caution[Not access control]
A condition decides what the browser does next; it runs on the user's machine, where it can be
changed. Never use it to keep anyone from a page, an action or a value: that stays with `access:`,
`@EyesOnly` and the checks of the server action itself.
:::

## Drawers and dialogs

- When the action's own answer closes the drawer or dialog the flow started in (a save that closes
  its form), the action counts as ok and `onSuccess` runs. After the close, only `Emit` and
  `Navigate` may follow; any other step ends the flow with a console note.
- When the user closes the drawer while the action runs, the flow is cancelled.
- An answer with an error closes nothing and counts as an error.

## Menu flows

A flow started from the menu (an app shell's `actions:`) has no page: `state` and `data` are empty.
It reads `appState`, `appData` and `route` (the route parameters of the page on view).

**IntelliJ plugin and desktop app:** a menu flow can't wait for a server action in 3.5. If a later
step depends on how that action ends (`onSuccess`, `onError` or a step after it), the flow stops
before the action, nothing is sent, and the user is told. As the last step it runs as before, and
REST actions are waited for. Pages wait as everywhere else.

## Limits

- A flow is checked before anything runs: an unknown step type, a `RunAction` without `actionId`, or
  a definition past the limits (500 declared steps, 20 nested branches, a condition over 1000
  characters) runs nothing. The user sees "These steps stopped: the way they are defined has a
  mistake." and the details go to the console.
- A flow runs at most 100 steps, and can start other flows up to 5 deep.
- Waiting steps are declared on an action. A server method that returns them as its answer is refused
  with an error that says so.
- An action queued while offline (`@Action(offline = QUEUE)`) has not run yet when it is queued: put
  nothing that depends on how it ends after it.

## Older renderers

A flow that uses `onSuccess`, `onError` or `when` reaches the browser as one `Flow` command. A
renderer older than 3.5 ignores it, so its button does nothing; flows that don't use them work as
before. The server logs once per renderer that does not run them, naming the version to upgrade to
(Mateu 3.5.0 or later).
