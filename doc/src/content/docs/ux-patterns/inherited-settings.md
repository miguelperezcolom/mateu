---
title: Settings with inherited levels
description: One set of settings at several levels — instance, group, project, user — where the lower level wins; every field says where its value comes from and offers to override or reset it.
---

**Status:** ✅ Composed template — a form with a context switcher, runtime descriptions and read-only state, and field actions

## Intent

Many products keep the same settings at several levels: the whole instance, a group (team,
region, company), a project (shop, property, site) and the user. A value set at a lower level
**overrides** the one above, and a value nobody set is **inherited**. The hard part for the person
editing is not the value itself but *where it comes from*. Before changing anything, they need to
know: "is this 90 mine, or did it come from the group?", "if I change it here, what am I
overriding?", "how do I go back to what the group says?".

This template answers those three questions on every field:

- the header picks the **level being edited**;
- each field shows the **effective value** and, under it, its **source** ("Inherited from Group ·
  Platform team" or "Set here — overrides Instance: main");
- an inherited value is **read-only** until the user chooses **Override**;
- **Reset** drops the override, and the inherited value comes back.

![Settings with inherited levels in Vaadin: the level switcher in the header, each field with its source under it, Override / Reset beside it — the first field just overridden](/images/docs/inherited-settings/vaadin.png)

## Solution

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

| Part of the template | How |
|---|---|
| The level being edited | `RecordSwitcherSupplier` with `SwitcherType.context`: the header's switcher; picking a level calls `switchTo`, which reloads the effective values and returns `this` |
| Where each value comes from | `DescriptionSupplier`: the field's helper text, computed per request |
| Inherited = read-only | `ReadOnlySupplier`: read-only unless the current level sets the value |
| Override / Reset | two `@FieldAction`s per field; the method takes a `FieldActionEvent` (`fieldId()` says which setting) |
| Re-render after a change | return `this` (not `new State(this)`): descriptions and read-only state are recomputed, not only the values |

```java
@UI("/inherited-settings-demo")
@Overline("Settings")
@Title("Workspace settings")
public class LayeredSettings
    implements RecordSwitcherSupplier, DescriptionSupplier, ReadOnlySupplier {

  static final List<Option> LEVELS = List.of(
      new Option("instance", "Instance"),
      new Option("group", "Group · Platform team"),
      new Option("project", "Project · Storefront"),
      new Option("user", "User · you"));

  /** level → setting → value; the lowest level that sets a value wins. */
  static final Map<String, Map<String, String>> STORE = new ConcurrentHashMap<>();

  @Hidden String level = "project";

  @Section("Code and reviews")
  @Label("Keep build logs (days)")
  @FieldAction(method = "override", label = "Override")
  @FieldAction(method = "reset", label = "Reset")
  String retentionDays;

  @Override
  public RecordSwitcher switcher(HttpRequest httpRequest) {
    return new RecordSwitcher(LEVELS, level, SwitcherType.context, "Level", false, false);
  }

  @Override
  public Object switchTo(String value, HttpRequest httpRequest) {
    level = value;
    // load the effective values for the new level
    return this;
  }

  @Override
  public String description(String memberName, HttpRequest httpRequest) {
    // "Set here — overrides Group · Platform team: 90" or "Inherited from Instance"
    return STORE.getOrDefault(level, Map.of()).containsKey(memberName) ? "Set here" : "Inherited";
  }

  @Override
  public boolean isReadOnly(String memberName, HttpRequest httpRequest) {
    return !STORE.getOrDefault(level, Map.of()).containsKey(memberName);
  }

  public Object override(FieldActionEvent event) {
    STORE.computeIfAbsent(level, l -> new ConcurrentHashMap<>())
        .put(event.fieldId(), String.valueOf(event.value()));
    return List.of(this, Message.success("Now set at this level"));
  }

  public Object reset(FieldActionEvent event) {
    STORE.getOrDefault(level, new HashMap<>()).remove(event.fieldId());
    return List.of(this, Message.success("Back to the inherited value"));
  }
}
```

The full demo has five settings in two sections and the inheritance rule written out (the source
of a value, and what an override hides). It also refuses a reset at the instance level and saves
only the values set at the current level. It is `LayeredSettings` in `demo-redwood-showcase`,
route `/inherited-settings-demo`.

### In YAML

The gallery page `tpl-inherited-settings` is served by every backend. It has a
`recordSwitcher: {type: context, …}` on the `type: Form`, and its fields carry a `description`,
`readOnly` and `fieldActions`. A YAML page describes one state of the screen: the inheritance rule
itself lives in the backend that answers the actions.

## Where it works

- **Vaadin**: the level switcher beside the title, the source under every field, read-only values
  shown as text, Override / Reset beside the field, a toast after each change.
- **Redwood**: the level as Redwood's context switcher in the title (*Workspace settings ·
  Project · Storefront ⌄*). Override, Reset and the level switch work, and the read-only fields keep
  their muted border.

![The same page in Redwood after switching to the user level](/images/docs/inherited-settings/redwood.png)

**Known gaps** (`design/framework-design-backlog.md` §16.3):

- **Redwood does not draw the field's description.** The *source* of each value travels on the
  wire but isn't shown, and the source is the heart of this template.
- Redwood places the field actions under the field, not beside it.
- A field action can't be hidden or disabled per field, so both buttons always show (Override on a
  value already set here, Reset on an inherited one). The demo answers those clicks with a warning.
- There is no "source" chip or badge on a field, so the source has to be shown as helper text.

## When to use it

Use it whenever the same setting exists at more than one level and a lower level wins: tenant /
company / site / user preferences, price or tax rules by country / region / shop, notification
policies by organisation / team / person. For a single level, a plain form with sections is enough.

## Related

- [Admin area](/ux-patterns/admin-area/): the rest of an object's administration, ending in a danger zone
- [Record page](/ux-patterns/record-page/)
