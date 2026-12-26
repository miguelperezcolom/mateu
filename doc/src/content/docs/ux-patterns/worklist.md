---
title: Worklist / inbox
description: A team's tasks as a rail of groups — assigned to me, the team's unclaimed queue, done today — beside the selected task, which is claimed, completed or released in place.
---

**Status:** ✅ Composed template — `@KPI` figures, a `TaskQueue` and the selected task's detail in a `SplitLayout`

## Intent

This is the screen of whoever works through a queue: claims, approvals, tickets, back-office
checks. It has to answer four questions, in order:

1. *How much do I have, and is any of it late?*: the header figures.
2. *What's next?*: my tasks, sorted by due date, with overdue and due-today flagged.
3. *What can I pick up?*: the team's unclaimed tasks, each with **Claim** on its card.
4. *What do I do with this one?*: the selected task beside the list, with **Complete** and
   **Release to the team**.

Completing a task moves the selection on to the next task of mine, so the person never goes back
to a list to choose again.

![The worklist in Vaadin: the shift's figures in the header, my tasks / team queue / done today as groups of cards with their badges, the selected task beside them with Complete, Release and its history](/images/docs/worklist/vaadin.png)

## Solution

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

| Part of the template | How |
|---|---|
| The shift's figures | `@KPI int` fields, recomputed after every change |
| My tasks / team queue / done | one [`TaskQueue`](/ux-patterns/task-queue/) with three `QueueGroup`s; overdue / due today / priority as `Chip` badges |
| Claim from the card | `QueueItem.actionLabel("Claim").actionId("claim")`: the card's own button, sent with `_item` |
| Pick a task | the queue's `actionId`: the method stores the id and returns `this` |
| The selected task | a `Card` with the facts, the buttons that fit its state, and a `Timeline` of its history |
| Side by side | a `SplitLayout` (master = queue, detail = card) |

```java
@UI("/worklist-demo")
@Overline("Work")
@Title("My tasks · Claims team")
@PageWidth(PageWidthStyle.FULL_WIDTH)
public class TaskInbox {

  @Hidden String selected = "T-311";

  @KPI @Label("Assigned to me") int mine = 3;
  @KPI @Label("Unclaimed in the team") int unclaimed = 3;

  @Label("")
  Callable<Component> workspace = () -> SplitLayout.builder()
      .fullWidth(true)
      .master(TaskQueue.builder()
          .actionId("openTask")
          .groups(List.of(
              new QueueGroup("Assigned to me — 1", List.of(
                  QueueItem.builder().id("T-311").title("Approve repair estimate")
                      .caption("T-311 · Marta Iglesias")
                      .badges(List.of(new Chip("Overdue", "error")))
                      .selected("T-311".equals(selected)).build())),
              new QueueGroup("Team queue — 1", List.of(
                  QueueItem.builder().id("T-325").title("Verify bank details")
                      .caption("T-325 · Pieter de Vries")
                      .actionLabel("Claim").actionId("claim").build()))))
          .build())
      .detail(Card.builder()
          .title(new Text("Approve repair estimate", TextContainer.h3))
          .content(HorizontalLayout.builder().spacing(true).content(List.of(
              Button.builder().label("Complete").actionId("complete")
                  .buttonStyle(ButtonStyle.primary).build(),
              Button.builder().label("Release to the team").actionId("release").build()))
              .build())
          .build())
      .build();

  @Action
  public Object openTask(HttpRequest httpRequest) {
    selected = String.valueOf(httpRequest.runActionRq().parameters().get("_item"));
    return this;
  }

  @Action
  public Object claim(HttpRequest httpRequest) {
    var id = String.valueOf(httpRequest.runActionRq().parameters().get("_item"));
    // assign the task to the caller (refuse if someone was quicker), select it
    selected = id;
    return List.of(this, Message.success(id + " is yours"));
  }
}
```

The full demo has seven tasks, the figures recomputed after every change and a refusal when the
task was already claimed. Completing a task moves on to the next one. Release puts the task back
in the team queue, and every task shows its history. It is `TaskInbox` in
`demo-redwood-showcase`, route `/worklist-demo`.

### In YAML

The gallery page `tpl-worklist` is served by every backend. It has `kpis:` on the `type: Form`
and a `SplitLayout` whose master is a `TaskQueue` (cards with `actionLabel` / `actionId`) and
whose detail is the task's `Card`.

## Where it works

- **Vaadin**: queue and detail side by side with a draggable divider, the selected card
  highlighted, and Claim on the team cards. Claim, Complete and Release re-render the queue, the
  figures and the detail.
- **Redwood**: the same queue (Redwood action cards with badge chips), the figures as Redwood's
  header facts, and Claim, Complete and Release working.

![The same worklist in Redwood](/images/docs/worklist/redwood.png)

**Known gaps** (`design/framework-design-backlog.md` §16.4):

- **Redwood, Java demo: the `SplitLayout` inside the form stacks.** The queue is full width and the
  detail sits under it. The same layout at the top of a YAML page is drawn side by side.
- Redwood's "work-queue page" mode, used for a queue whose detail is an *island*, drops an inline
  detail. The demo avoids it, because its detail holds a `Timeline`.
- Redwood draws a `Card`'s subtitle twice.
- There is no worklist archetype (claim / complete / release, "my tasks vs team" buckets, auto-next)
  and no due-date sorting or SLA badge out of the box. The `TodoList` archetype acts on a click; it
  does not open a detail.
- **Python and .NET did not carry a queue card's own button** (`actionLabel` / `actionId`).
  Fixed in this PR.

## When to use it

Use it when people **work through** items assigned to them or to their team, and items move between
"mine", "the team's" and "done". To navigate a collection, use a listing; for one person's
to-do list where clicking opens the task, use the `TodoList` archetype.

## Related

- [Task queue](/ux-patterns/task-queue/): the component
- [Report catalogue with scheduling](/ux-patterns/report-catalogue/)
