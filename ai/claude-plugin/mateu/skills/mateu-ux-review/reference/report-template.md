# Report template

Copy from here. Delete what does not apply.

---

# UX review — <app>, <date>

**Version:** … · **Renderer:** … · **Themes and widths:** … · **Data:** demo, <where it comes from>
**Users and what they do:** … *(assumed, if nobody told you)*

## The answer

<Do the screens look good? Do they make sense? Two or three sentences.>

Fix first:

1. …
2. …
3. …

## Screens

| Screen | Made from | Information architecture | UX | Graphic design | Verdict | Screenshot |
|---|---|---|---|---|---|---|
| `/orders` | plain class, no hints | Acceptable: the customer is the ninth column | Good | Good: clean, aligned, rows first | Acceptable: the order of the columns hides who the order is for | `shots/orders-light-1440.png` |

*Made from*: plain class or YAML with no hints, with hints, or composed by hand. Each layer and the verdict are *good*, *acceptable* or *needs work*; the verdict is never
better than the worst layer.

## 1. Information architecture

**Verdict:** … — <the reason, in one sentence>

**Main task of each screen:** `/orders` — find an order and see whether it can ship. *(assumed)*

| Object | Relationships | Calls to action | Attributes, most important first |
|---|---|---|---|
| Order | one customer, many lines | ship, cancel | number, customer, state, total, date |

<Where the screen and this table disagree: header, tabs, default columns, actions, links.>

Rules broken: IA-06 …

## 2. UX

**Verdict:** … — <the reason, in one sentence>

<Pattern, behaviour, messages, accessibility. What the tasks below showed.>

Rules broken: LST-02 …

## 3. Graphic design

**Verdict:** … — <the reason, in one sentence>

<Hierarchy (blur test), type, spacing, alignment, colour, density, icons, light and dark.>

Rules broken: none

## Findings

| ID | Priority | Screen | Finding | Method | Reference | Status |
|---|---|---|---|---|---|---|
| LST-COLUMNS | P2 | `/orders` | **Observed.** The customer is the ninth column and is off screen at 1440 (`shots/orders-light-1440.png`). Fault: **both** — the class declares it ninth, and the default shows all of them. Suggest: … | information architecture | SCR-04, IA-06, LST-02 | open |

- **ID**: short and stable, so it can be followed in the next review.
- **Finding**: observed or assumed, the evidence, whose fault (generator, app, both, upstream) and a
  suggestion.
- **Method**: whole screen, information architecture, rules, task, measurement (say which tool).
- **Reference**: the rule ids. If there is none, say what principle it breaks.
- **Status**: open, fixed, deferred (why), upstream.

For a native app use the columns `ID | Screen | Steps | Evidence | Method | Reference | P | Status`.

## Tasks

| Task | Profile | Completed | Steps | Errors | Where it hesitated |
|---|---|---|---|---|---|
| Find yesterday's failed orders and retry one | first time, mouse | yes | 6 | 1 | Looked for "failed" in the menu |

## What works well

- …

## Not reviewed, and assumptions

- …
