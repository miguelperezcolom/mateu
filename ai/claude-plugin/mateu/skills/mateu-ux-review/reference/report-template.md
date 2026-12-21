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

| Screen | Made from | Looks good? | Makes sense? | Verdict | Screenshot |
|---|---|---|---|---|---|
| `/orders` | plain class, no hints | Yes: clean, aligned, rows first | Partly: the customer is the ninth column | Acceptable: the order of the columns hides who the order is for | `shots/orders-light-1440.png` |

*Made from*: plain class or YAML with no hints, with hints, or composed by hand.

## Findings

| ID | Priority | Screen | Finding | Method | Reference | Status |
|---|---|---|---|---|---|---|
| LST-COLUMNS | P2 | `/orders` | **Observed.** The customer is the ninth column and is off screen at 1440 (`shots/orders-light-1440.png`). Fault: **both** — the class declares it ninth, and the default shows all of them. Suggest: … | whole screen | SCR-04, LST-02 | open |

- **ID**: short and stable, so it can be followed in the next review.
- **Finding**: observed or assumed, the evidence, whose fault (generator, app, both, upstream) and a
  suggestion.
- **Method**: whole screen, rules, task, measurement (say which tool).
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
