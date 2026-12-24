---
title: "Upgrading to 3.3"
description: "What an application on Mateu 3.0 or 3.1 has to change, and what its users will notice, when it moves to the latest 3.3 release."
---

3.0 and 3.1 are no longer supported: 3.0.29 and 3.1.3 are the last releases of those lines (see the
[Support policy](/reference/support-policy/)). This page says what changes when an application moves
from either of them to the latest 3.3 release. A minor never breaks the public API or the wire
([Stability & versioning](/reference/stability-and-versioning/)), so for most applications the upgrade
is a version bump; what follows is what to set, and what to check, after it.

:::caution[Running more than one instance?]
Since 3.3.1 every instance must have the **same `mateu.uploads.secret`** (`MATEU_UPLOADS_SECRET`; .NET
`UploadsSecret`, Python `uploads_secret`), **even if the app has no upload fields**: the lists a page
embeds are signed with it, and an instance with another secret answers their requests with 403. Without
the setting each instance makes up its own. And **pages opened before the upgrade must be loaded again**:
until then, and during a rolling upgrade until every instance runs the new version, the lists inside them
can answer 403.
:::

We checked it by upgrading, with no change to their code, the bank demo as it was in 3.1.3 and the
front-office demo as it was in 3.0.29 (Java, Spring MVC), the Quarkus demo of 3.1.3, the .NET starter
of 3.1.3 and the Python starter of 3.0.29. All of them built, started and served the same pages. The one
difference we saw is listed below: dates in a record's lists are written in the language of the
interface.

## 1. Change the version

Every Mateu artifact of a release has the same version: change it in one place (`mateu.version`, or the
`io.mateu:mateu-bom`), in every `Mateu.*` package reference, and in `mateu-ui` for Python. Never mix
versions in one app.

**The annotation processor too.** `mateu-annotation-processor-quarkus` (Quarkus),
`mateu-annotation-processor-mvc` (Spring MVC) or the one of your framework has to be the same Mateu version
as the rest. It usually sits in `annotationProcessorPaths` of `maven-compiler-plugin` with a version of its
own: write `${mateu.version}` there too, or change it by hand.

## 2. What you have to set or change

From 3.0 and from 3.1:

- **Several instances, and pages already open:** see the box at the top of this page.
- **Buttons on a record (`@ViewToolbarButton`) no longer ask for confirmation unless you say so.** In
  Java nothing changes for a plain button. In .NET, Python and TypeScript a plain button used to ask, and
  now runs at once. Set `confirmationRequired = true` (or write a confirmation text) on every button that
  deletes something or cannot be undone.
- **An `Amount` without a locale** is written in the language of the interface, not always the German way
  (`1.552,00 €`). To keep the old format, give the locale: `new Amount("EUR", 1552, "de-DE")`.

Only from 3.0:

- **The web client keeps the sign-in token in memory**, not in a cookie or in web storage. A reload signs
  in again (usually silently at the identity provider), and tabs no longer share one token. If your page
  set the token itself, use `setAuthTokenProvider`; `configureAuthToken({ storage: … })` still works for
  now, with a warning. See [Where the token lives](/java-user-manual/advanced/token-storage/).
- **A small list inside a form is edited in its rows.** An editable `List<Row>` field with 1 to 5 plain
  fields (text, number, boolean, date, choice) and nothing declared about its editing now edits in the
  cells instead of opening a form beside the grid. To keep the form, declare it with
  `@DetailFormCustomisation` (or `@MasterDetail`, `@OnRowSelected`; `[DetailForm]`, `DetailForm()`,
  `@detailForm()` in .NET, Python and TypeScript). See
  [Grids](/java-ui-definition/grids/#editing-the-rows-of-a-list-in-the-row-or-in-a-form).
- **A collection-detail page draws its collection as a listing** (a list, or a tree when rows have
  children). Existing `CollectionDetail` code keeps working; check how the page looks.

## 3. What your users will notice

From 3.0 and from 3.1:

- **Dates and numbers in a record's lists** (`List<Row>` fields) are written in the language of the
  interface (`12/1/2026` instead of `2026-12-01`), and numbers line up at the end, as in listings.
- **`@KPI` figures** that are dates, times or amounts are formatted by their type in the language of the
  interface.
- **A record with key figures keeps its header in view** when the page scrolls (Vaadin and Aura).
- **The busy button:** while an action runs, the button that started it shows a spinner, and the rest of
  the page stays usable instead of being covered.
- **Redwood** pages follow Redwood's page guide more closely: margins, a single "⋮" menu for row
  actions, listing columns sized to their content, list items on a phone, the search button in the header.
- **A record that no longer exists** says so instead of opening empty.

## 4. What else to read

- The *Before you upgrade* and *Changed* sections of every release between yours and the latest 3.3 in the
  [CHANGELOG](https://github.com/miguelperezcolom/mateu/blob/master/CHANGELOG.md): 3.1.0, 3.1.1, 3.1.2,
  3.2.0, 3.3.0, 3.3.1, 3.3.2 and 3.3.3 from 3.0; 3.2.0, 3.3.0, 3.3.1, 3.3.2 and 3.3.3 from 3.1. Don't skip *Before you upgrade* of 3.3.2: your
  own access rules count in more places since then, so try the application with a user of each role.
- The fixes of the latest 3.3 release that 3.0.29 and 3.1.3 do not have are listed in its release notes
  and in [Security](/security/).
