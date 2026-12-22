---
title: Admin area
description: One object's administration as a page of sections with a sticky index — general, members, security, integrations — ending in a danger zone for the irreversible actions.
---

**Status:** ✅ Composed template — a form with `@Section`s, `@Toc`, read-only grids and a danger zone of confirmed buttons

## Intent

Every workspace, project, shop or account has an administration screen, and they all look alike:
a few groups of settings (general, members, security, integrations), each short, all on one page so
nothing is hidden behind a tab. A side index jumps between them. At the very end comes the
**danger zone**: transfer, archive, delete. These are set apart so nobody reaches them by accident,
drawn in the error colour, and each one asks a question that **names the consequence** before it
runs.

![The admin area in Vaadin: sections with the sticky index on the right, members and integrations as grids, and the danger zone at the end asking before deleting](/images/docs/admin-area/vaadin.png)

## Solution

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

| Part of the template | How |
|---|---|
| Sections | `@Section("General")`, `@Section("Members")`… on the fields |
| Side index | `@Toc` on the class (it shows on its own above four sections; `@Toc` forces it) |
| Members, integrations | `@ReadOnly List<record>` fields: read-only grids; `@Status` on a column for its state |
| Danger zone | the last section: a `Card` holding the irreversible actions as `Button`s with `color(ButtonColor.error)` and `confirm("…")` |
| Saving the rest | one primary `@Toolbar` button |

```java
@UI("/admin-area-demo")
@Overline("Administration")
@Title("Storefront workspace")
@Toc
public class WorkspaceAdmin {

  public record Member(String name, String email, String role) {}

  @Section("General") @NotEmpty String name = "Storefront";
  @Section("General") String description = "The web shop, its checkout and the order API";

  @Section("Members") @Label("") @ReadOnly
  List<Member> members = List.of(new Member("Amara Okafor", "amara@example.com", "Owner"));

  @Section("Security") @Label("Require two-step sign-in") boolean twoStep = true;

  @Section("Danger zone")
  @Label("")
  Callable<Component> dangerZone = () -> Card.builder()
      .content(VerticalLayout.builder().spacing(true).content(List.of(
          new Text("These actions cannot be undone from here. Each one asks first."),
          HorizontalLayout.builder().spacing(true).content(List.of(
              Button.builder().label("Archive workspace").actionId("archiveWorkspace")
                  .color(ButtonColor.error)
                  .confirm("Archive Storefront? It becomes read-only for everyone.").build(),
              Button.builder().label("Delete workspace").actionId("deleteWorkspace")
                  .color(ButtonColor.error)
                  .confirm("Delete Storefront and its 4 members' access? This cannot be undone.")
                  .build())).build())).build())
      .build();

  @Toolbar(buttonStyle = ButtonStyle.primary)
  public Message save() {
    return Message.success("Settings of " + name + " saved");
  }

  @Action
  public Message deleteWorkspace() {
    return Message.error("Storefront scheduled for deletion in 7 days");
  }
}
```

The full demo adds visibility, idle sign-out and IP ranges, the integrations with their state, and
*Transfer ownership*. It is `WorkspaceAdmin` in `demo-redwood-showcase`, route `/admin-area-demo`.

### In YAML

The gallery page `tpl-admin-area` is served by every backend. It uses `FormSection`s; members and
integrations are read-only `stereotype: grid` fields; the danger zone is an outlined `Card` with
`color: error` buttons carrying `confirm`. With five sections, the index shows on its own.

## Where it works

- **Vaadin**: the sticky index on the right (it highlights the section in view), the danger zone
  in an outlined card, and the confirmation dialog with the action's own label on a red button.
- **Redwood**: the same sections and index, red outlined buttons, and Redwood's confirmation dialog
  with the destructive action in red.

![The same page in Redwood, with its section index](/images/docs/admin-area/redwood.png)

**Known gaps** (`design/framework-design-backlog.md` §16.3):

- There is no **danger zone** container. A `Card` has no error tone or border, so the zone is set
  apart only by its place and its red buttons.
- `@Status` on a column of a `List<record>` field is not applied: *Failing* and *Connected* get the
  same grey pill.
- The YAML `type: Form` has no `toc` key, so it relies on the "more than four sections" heuristic.
- In Redwood, a `Listing` placed directly in a YAML `FormSection` turns the page into a search page
  (the listing moves to the top and the sections disappear). Read-only grid fields avoid it.
- A real admin area often has a **side nav** of separate pages (one per section) rather than one
  long page. That is the app's menu today; the *link cloud* (#1609, 3.4) will give the overview
  page that lists them.

## When to use it

Use it for the administration of one thing: a workspace, project, account, shop or property. Use it
when its settings fit on a page and a few actions are irreversible. When the same settings exist at
several levels, use [settings with inherited levels](/ux-patterns/inherited-settings/).

## Related

- [Settings with inherited levels](/ux-patterns/inherited-settings/)
- [Record page](/ux-patterns/record-page/)
