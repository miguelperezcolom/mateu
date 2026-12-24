---
title: "Permissions in YAML"
description: "Choose which routes, menu items, actions and components of a YAML-authored app each user gets, by role, group, scope or permission."
---

**Never base your application's security on what happens in the UI.** In Mateu you choose which menu entries, fields and
buttons are shown. Your backend decides, in each use case, what each person may do and what information they get. See
[What Mateu secures and what your application secures](/deploy/who-secures-what/).

A YAML-only app restricts what each user sees and does with the same rules the annotations
`@EyesOnly`, `@ReadOnlyUnless` and `@DisabledUnless` express in Java. Same four dimensions, same
matching, **same evaluator**: the YAML keys are read by the very `Authorizer` that reads the
annotations. There is one rule, written two ways.

If a page or an action has a class or a method behind it, declare the role there: it then holds whatever address is
used to open it. If another page shows that class inside it, in a field, a dialog or a drawer, put the role on that
field or button too. Use the keys in the file for pages that are only YAML.

```yaml nocheck
# specs/ui/routes.yaml
routes:
  - route: admin/users
    layout: users.yaml
    access: {roles: [admin]}          # anybody else gets 403, here and on every nested route

# specs/ui/app.yaml (type: AppShell)
menu:
  - {type: RouteLink, label: Users, route: admin/users}        # hidden: it inherits the route's access
  - {type: RouteLink, label: Audit, route: audit, access: {roles: [auditor]}}

# specs/ui/users.yaml (a page definition)
actions:
  - id: delete
    access: {roles: [manager]}        # not advertised, buttons naming it disabled, 403 if called
    restAction: {source: {ref: users-delete}}
layout:
  type: VerticalLayout
  content:
    - {type: FormField, id: salary, label: Salary, readOnlyUnless: {roles: [hr]}}
    - {type: FormField, id: notes, label: Notes, eyesOnly: {groups: [staff]}}
    - {type: Button, label: Archive, actionId: archive, disabledUnless: {roles: [manager]}}
```

## The restriction

Every key takes the same object:

```yaml
access:
  roles: [admin, manager]        # Keycloak realm/client roles, or a top-level `roles` claim
  groups: [staff]                # the `groups` claim
  scopes: [orders:write]         # `scope` (space-delimited) or `scp`
  permissions: [orders.delete]   # the `permissions` claim
```

- **AND across dimensions, OR within one.** The example needs (admin *or* manager) *and* staff
  *and* orders:write *and* orders.delete.
- A restriction with **no dimension** lets everybody through.
- **No token, or a malformed one, is denied.** Restricted content needs a Bearer token.
- Shorthand: `access: admin` or `access: [admin, hr]` lists **roles**.

The caller's identity is resolved exactly as for the annotations: the principal your framework
authenticated — Mateu does not authenticate, and never reads a Bearer token itself (see
[Security](/java-user-manual/advanced/security/#how-authorization-works)).

## Where each key goes, and what it does

| Annotation (Java) | YAML key | Where | Unauthorized caller |
|---|---|---|---|
| `@EyesOnly` on every page class | `access:` | a route entry in `routes.yaml` | **403** for the route and every route nested under its entry (its `children`, a crud's `/new`, `/:id/edit`) |
| `@EyesOnly` on a menu field | `access:` | an app-shell menu item | the item is not sent. A `RouteLink` with no `access:` of its own **inherits its route's**, so a link to a page you cannot open is not offered. A `Menu` group left empty disappears too |
| `@EyesOnly` / `@DisabledUnless` on an action method | `access:` | an entry of a definition's `actions:` | the action is **not advertised**, every `Button` naming it is **disabled**, and a call that reaches the server anyway (dispatched, or proxied through `__restfetch__`) answers **403** |
| `@EyesOnly` on a field | `eyesOnly:` | any component of a definition | the component (and everything inside it) is removed |
| `@EyesOnly` on a page class | `eyesOnly:` / `access:` | the ROOT of a definition (its `layout:`, or a bare layout) | nothing of the page is left for the caller: **403**, before any state is hydrated or any action of its view model runs |
| `@ReadOnlyUnless` | `readOnlyUnless:` | any component | `readOnly: true` on it and on every `FormField` inside it |
| `@DisabledUnless` | `disabledUnless:` | any component | `disabled: true` (a `Button`, a `RouteLink`, a `Menu`…); a `FormField`, which has no disabled state, becomes **read-only**, also inside a disabled container |

**On a `Button`, `eyesOnly:` and `disabledUnless:` only change the screen.** The button isn't there, or is disabled, but
the action it calls can still be called. To protect the action, give it `access:` in the definition's `actions:`, or put
`@EyesOnly` on its method.

On a route, a route file, a `type: UI` file or an action, `eyesOnly:` means the same as `access:`, and so do
`readOnlyUnless:` and `disabledUnless:`: there is nothing there to show read-only. If it has several, all must hold.
Write `access:` there; the log says at startup which files have one of those two.

`access:` on a route closes that route and the ones nested under its entry. A page declared beside it, as an entry of
its own, stays open even if its path is longer. To restrict an application shell, put `access:` at the root of the
shell's own file, not only on its route: a page beside it that is open still draws the shell and can ask its sources.
The title of a restricted shell can be read without the role: put nothing secret in a title.
`access:` on a route does not keep its class out of other pages: if a page shows that class in a field, a dialog or a drawer, put the role on that field or button too. A key on
a menu item does not protect the page it opens: put it on the route.
`access:` on the route of a page that contains a list protects the page, not the list. Put the role on the list's
class (and on its record class), or give the list a route of its own in the routes file, with its own `access:`.

**What a closed page shows is not closed with it.** Closing a page, by its route or by a role on its class, does not close
the forms and lists that it shows in its fields, its tabs and its dialogs. They can still be opened without the page's
role, with what they load, and their buttons used: in Java, all those without a rule of their own; in .NET, Python and
TypeScript, those the application registers. In all four, a list inside the page still answers. If they need protecting,
put the role on the class itself:

```java
@EyesOnly(roles = "manager")
public class SalaryForm { /* … */ }
```

Then opening it answers 403: nothing of it is sent, nothing is saved and none of its buttons runs.
If more people can open another list, a button of that list or of its records can still show them that form: put the role
on the button too.
For a list, put the role on the list's class: what
the list declares goes with it (see below).

### What the address of a record covers

A list can be open to everybody and its records only to some:

```yaml nocheck
# specs/ui/routes.yaml
routes:
  - {route: 'recs/:id', access: {roles: [manager]}}
```

Without the role, the list still shows its rows, and these answer 403:

- the record's page, its form, saving it, deleting it and the buttons of its page;
- the record opened in the list's drawer, and a save from it;
- the deletion of ticked rows if one of them is such a record (nothing is deleted then), and undoing it;
- the same record where the list is shown at another address, inside another page for example.

Two things belong to the list, not to the record, and still work: **editing cells in the list**, if you turned it on,
in the columns that the list lets that user edit, and **your own buttons on the ticked rows**. Give the columns and the
buttons their own roles.

**Editing and creating have addresses of their own.** With `access:` on `recs/:id/edit`, those without the role can open
the record to read it, but not save it in the list, wherever the list is shown. With `access:` on `recs/new`, they can't
create one there. Deleting depends on `recs/:id`.

**Your own code has its own roles.** The address covers what Mateu opens and writes for the list, not what your methods
write to your store or answer: the `importRows` of an [import wizard](/ux-patterns/guided-import/#who-may-import), your
buttons on ticked rows or on other pages, the handlers of your own events, the results of your
[global search](/ux-patterns/global-search/), and the dialogs and wizards that a record's button opens. Put the role on
the class or the button that runs them, or check each record there.

**Which address counts** is the application's to say, never the browser's:

- the list's own: the ones that name its class in the routes file, or its `@UI`. With several, one that lets the user
  open the record is enough, except to open the closed page itself;
- with none of its own, the ones its menu entries give it (Java and TypeScript). In Java, only the entries that the
  user sees count, and one that opens the record is enough. In TypeScript, one that is closed is enough to refuse it;
- with neither, in a list that is only shown inside a page, the ones that hang from that page
  (`guests/:guest/rooms/:id`, where the guest's page shows `rooms`) and open no page of their own. If users get a 403
  there, give the list a route in the routes file.

If Mateu can't tell which record or which list a request is about, and some record there is closed to the user, it
refuses it.

A closed address that nothing ties to the list says nothing about its records. A list with no closed address for them,
only in a menu for example, has no such rule: put the role on its class or on its buttons.

**What a list declares goes with it.** When a list is closed to somebody, by a role on its class or by its address, the
classes it declares answer them 403 too, to open them and to use their buttons, options and calls: its rows, its detail
page, its edit and creation forms and its filters, the classes that answer their lookup fields (in Java, .NET and
Python, `@Lookup`), the forms that its own buttons and those of its records open, and the objects and rows inside them.
If what the method of a button returns doesn't name the form's class, the form needs a role of its own: put it on its
class, and on the classes of the objects and rows inside it. That is so for a method that returns `Object`, or a
`Dialog` or a `Drawer` with the form inside; in Python, also for one that doesn't say what it returns. In TypeScript no
method says it, so a form that `view()`, `edit()`, `creationForm()` or a button returns needs a role on its own class,
and so do the classes of the objects and rows inside it. Without it, somebody who doesn't have the list's role may be
able to open the form, see what it loads and use its buttons. A list that is only inside its records, or in the dialog
of one of their fields, is closed too when they can open none of those records. If a page they can open shows that list
as well, or it has a route of its own, it stays open. A page doesn't show it to them if its file keeps that field, or
the button that opens it, from them (`eyesOnly:`, or `access:` in `actions:`). If only the address of its records is
closed (`recs/:id`), filters with a class of their own stay open to whoever can open the list. So do the forms that the
list's own buttons open. In a crud, the filter bar and its lookup fields go on working for them too. The objects inside
the record's form go with that address too, unless a page they can open shows them. In TypeScript, only when the list is
a crud: with a list whose `view()` returns the form, put the role on the classes of those objects.

If only a role closes the list, one of those forms still works for them where a page they can open shows it, or has a
button that says it answers it: declare the form as the return type of the method, not `Object`. The same goes for a
list that is inside one of its records and that a button of another page opens. If an address closes the records, give
the form a route of its own. An object inside a form keeps working wherever a page they can open shows it.

In Java, if only a menu built in code shows the list, put the role on the classes of its forms too, not only on the
class of the list.

**Offline** follows the same rule. A device isn't sent the records whose address is closed to its user, and a change of
one is answered as rejected: it stays on the device, under "Needs your attention", with the reason. If the whole list is
closed to them, by its address or by a role on its class, the device gets none of its records. A
[dataset](/native/offline-operation/#security) with its own roles follows those instead.

**A rule for one record** (`recs/7`) goes by the id the request brings and by the one your list gives the record it finds,
so it also covers `07` if your list finds record 7 under it. For a list whose deletes can be undone and whose store takes
an id written in several ways, close all the records (`recs/:id`), which leaves the list open. The same if your store
returns a record with the id as it was asked for instead of its own: a rule for one record can't protect it there.

**A file with access keys must name its class with `viewModel:`**, unless the class has a route of its own:

```yaml nocheck
# specs/ui/shop/orders.yaml, the page of the menu entry "orders" of /shop
viewModel: com.example.OrdersPage
layout: …
```

The log names each file that needs the line. What a file hides or locks of a class is hidden or locked in its
subclasses too; a subclass's own file can only add to it. The `access:` of the whole class is not inherited: if a page
shows a subclass, put the role on the field or button that shows it.

If the class is the row of a list, give it a visible `id`: see
[lists whose rows hide something](/java-user-manual/advanced/security/#lists-whose-rows-hide-something).

If a page or an action has a class or a method behind it, declare the role there: it then holds whatever address is
used to open it. If another page shows that class inside it, in a field, a dialog or a drawer, put the role on that
field or button too. Use the keys in the file for pages that are only YAML.

:::caution[TypeScript backend, up to 3.3.1]
From 3.3.2, `access:` on a route also closes the class that its `viewModel` names and the routes nested under it, with a
`layout` of their own or not, as in the other backends. Up to 3.3.1 it only applied to a route with a `layout` of its own:
there, upgrade, or put the role on each class (`@eyesOnly`) and `access:` on every route with a `layout`.
:::

A field that ends up hidden or read-only for the caller is also checked on the way in: Mateu drops
much of what is sent for it, as one more barrier. Don't count on it: the use case has to check what the caller may change.

Mateu applies the rules of the class that a field declares. In a field without its own class (`Object`, `Any`, `object`,
`dynamic`, and lists or maps of them), it can't check what a caller adds: declare the class, or check it in your application.

### Why `access` here and `eyesOnly` there

The keys name what the restriction *does*:

- `access:` is about **reaching or invoking** something — a route you navigate to, a menu item you
  click, an action you run. Refused, it is simply not there for you (and 403 if you insist).
- `eyesOnly:`, `readOnlyUnless:` and `disabledUnless:` are **presentation states of a component**
  on a screen you *can* open. They keep the annotations' names on purpose, so a Java developer
  reads a YAML definition the same way they read a class.

A component also accepts `access:` as a synonym of `eyesOnly:`; the schema advertises `eyesOnly`.

## Applied on the server

These keys are applied on the server, not in the browser, as one more barrier. The use case has to check, for reading and for
writing: see [What Mateu secures and what your application secures](/deploy/who-secures-what/). The server resolves the caller's
identity, rewrites the definition (or the app shell) for it **before** mapping it to the wire, and strips the keys. If
somebody mustn't have a value, the use case doesn't return it. The [pinned route
parameters](/concepts/routes-and-mounts/#precedence) are re-applied there too.

A **partial** is no exception: the keys inside a `type: Partial` (and its `${i18n.…}` texts) are
applied exactly as if its content were written in the page that references it — the server expands
the partials into the definition first, then applies access and translations to the whole tree.
So is a **business component** of `components.yaml` (a `type: ComponentRef`), and so is a partial or
business component drawn inside a page written in **code** (`new Partial("payroll")` /
`new ComponentRef("Payroll")` in a Java `ComponentTreeSupplier`, a C# or Python view building its
own tree, or a YAML layout bound to a code view model).

### The keys follow the view model, not the URL

A request names the route it is for and, separately, the view model it talks to. The keys of a
route bound to a view model protect that **view model**: when a request names a view model that
`routes.yaml` binds, at a route that does not bind it (another route, an unknown one, none), the
view model's **own** routes decide — at least one of them must be reachable for the caller (else
**403**), and the locks, hidden fields and refused actions of **every** route that binds it apply.
A sub-path of a bound route (a crud's `/payroll/7`, `/payroll/7/edit`) keeps that route's locks. Mateu leaves the value of a field that a layout hides from the caller out of much of what it sends.

### What is sent for a locked field

Hiding a field or drawing it read-only only changes the screen; a client can still post any state
it likes. Your use case checks what the caller may change. As one more barrier, the server applies the same
keys on the way **in**, and drops much of what is sent for such a field: before the incoming state is
written into the view model — the routed view, a nested form, a crud editor, a wizard step, an
embedded island — it looks at the fields the caller may not see (`eyesOnly:`) or may not edit
(`readOnlyUnless:`, `disabledUnless:`). Don't count on it: the use case has to check. For a field that declares its class, it looks wherever it is declared: in the page's own definition, in a
partial or business component it uses (followed through the partials they nest — a piece inside a
section the caller may not see locks all of its fields), and in the annotations of a code view.

This holds for the keys that go by role: `eyesOnly:` (or `access:`), `readOnlyUnless:` and `disabledUnless:`.
`readOnly: true` and `hidden: true` are not such keys: they hold for everybody. In a page of your own, the value of such a
field comes back as the request sends it, so your code must load it again before it decides anything with it.

The check is **strict**: a view that can draw partials or business components — a code view that
builds its own component tree (or holds components, or has a method returning them), an adapted
model, a YAML layout — is checked against **every** partial and business component of the app that
declares access keys, every time, not only against the pieces it happens to draw. A page may draw a
piece only in some state (`if (state.showBonus) …`), so what the server saw it render before can
never decide what is writable now. (On .NET and Python a partial can only be used from YAML, where
it is part of the page's own definition, so there the app-wide check covers the business
components.)

That has one consequence worth knowing: **field names are app-wide** for this purpose. If some
partial or business component locks a field called `bonus` for the caller, a `bonus` posted to an
unrelated view that can draw pieces is dropped too, even though that view never shows that piece.
The WARN names the piece that locked it — rename one of the two fields if they are unrelated.

It fails **closed**: if the access keys of a partial or business component cannot be evaluated for
the request, none of its fields is writable. When no spec file declares access keys at all, none
of this costs anything. Each dropped field is logged once at WARN, naming the partial or component
that locks it (then at DEBUG).

Hiding is UX, not authorization. As with the annotations, the REST endpoints your screens call must
still check who is calling.

## Name page files `.yaml`

A page is read from `specs/ui/<route>.yaml`. A page file that ends in `.yml` is **not read**, and
neither are the rules in it: rename it to `.yaml`. At startup the log names each one, in a line that
says `is not read`. Partials, files another file names and files with a `type:` can end in either.

## Static bundles and Play

A statically deployed bundle has **no server and no identity** to check a restriction against, so
there the keys are cosmetic:

- `staticOnly` (`-Dmateu.bundle.static=true`) **fails the build** when a route declares `access:`
  or its definition declares any of the keys (`StaticSafetyCheck`) — exactly as it does for
  `@EyesOnly`. A screen that depends on who asks cannot be one file for everyone.
- A non-static (hybrid) bundle keeps those routes **backend-served**: they are not pre-rendered nor
  shipped as raw definitions, and the backend answers them per user. A definition that declares
  access keys (in itself or in a partial it uses) never travels in `manifest.json`; one shared by a
  public route and a route with `access:` does, and the browser still refuses to expand it for the
  restricted route — it asks the backend.
- The browser-side expander (specs-only bundles, the visual editor's **▶ Play**) has no identity
  either: it renders the definition **as authored, unrestricted**, and warns once in the console.
  Play shows you everything; check restrictions against a running backend.

## See also

- [Security](/java-user-manual/advanced/security/) — the annotations and the token.
- [Route registry](/concepts/routes-and-mounts/) — where `access:` on a route lives.
- [App shell as data](/define/yaml/app-shell/) — the menu `access:` filters.
- [Translations in YAML](/define/yaml/translations/) and [Environments](/deploy/environments/) — the other two pieces a YAML-only app needs.

**See it live in the Explorer:** [Permissions (role switcher)](https://explorer.mateu.io/behaviour/app/permissions)
