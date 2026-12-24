---
title: "Known issues"
description: "Current limitations of Mateu 3.0 that an application can run into, each with its workaround."
---

This page lists the limitations of the current release that you can hit when building or running an
app, and what to do about each one. It covers behaviour, not missing features: the full list of
what each server and renderer supports is the [feature parity matrix](/reference/parity/).

An item leaves this page in the release that fixes it, and the [CHANGELOG](https://github.com/miguelperezcolom/mateu/blob/master/CHANGELOG.md)
says so. If you hit something that is not listed here, report it on
[GitHub issues](https://github.com/miguelperezcolom/mateu/issues). Security problems go through the
private channel in [SECURITY.md](https://github.com/miguelperezcolom/mateu/blob/master/SECURITY.md),
never a public issue.

## Deployment

### Micronaut on JDK 21–23: virtual-thread pinning under load

On JDK 21–23 a virtual thread that blocks inside `synchronized` pins its carrier thread. Micronaut
runs Mateu's actions on virtual threads there, so a burst of requests can stall. This is a JVM
limitation. The adapter warns about it once at startup.

**Workaround:** run on JDK 24 or later, or set `micronaut.executors.blocking.virtual=false`. See
[Micronaut](/java-create-your-project/micronaut/).

### Long-running actions and proxy read timeouts

Streamed actions (server-sent events) send `X-Accel-Buffering: no` and
`Cache-Control: no-cache, no-transform`, so nginx's default buffering does not hold them. A proxy's
**read timeout** still applies: a task that sends nothing for longer than that is cut off.

**Workaround:** raise the read timeout for `…/mateu/v3/sse/` above your longest silent stretch. A
proxy that ignores `X-Accel-Buffering` also needs buffering turned off there
(`proxy_buffering off;` in nginx terms).

### Permissions in static bundles and in Play are cosmetic

`access:`, `eyesOnly`, `readOnlyUnless` and `disabledUnless` are enforced by the server on every
request. A static bundle has no server, and the visual editor's Play mode shows the page
unrestricted, so there they decide nothing.

**Workaround:** never rely on a static bundle to hide data: the API behind it must enforce access
itself. See [Permissions in YAML](/define/yaml/permissions/).

## Renderers

### Accessibility gaps against WCAG 2.2 AA

The Redwood renderer still has no keyboard or single-pointer alternative for the planning board and
drop zones and does not keep the focused control clear of pinned regions; on the web, dropping rows
on a drop zone without dragging needs row selection on the listing; and the 2026-11 fixes are
verified by component tests, not with assistive technology. The full list, per renderer, is in the [accessibility conformance report](/quality/accessibility-conformance/#known-gaps-in-one-list).

**Workaround:** most have an author-side mitigation listed there (an action beside a drag-only
board, no auto-dismissing banners for content users must read).

### A listing whose first load fails shows an empty table

When the source behind a listing answers its first load with an error (a 401, a 404), the table
stays empty and only the browser console says why, on the Vaadin and Redwood renderers. A failed
call later on (a search, a page change) does show the service's error.

**Workaround:** give the endpoint a sample (`sample:` on the source) while it does not exist, and
check the console when a listing stays empty.

### Vaadin: a `${i18n.…}` title of an `@UI` app class is shown untranslated in the shell header

The app class's `@Title("${i18n.x}")` is painted as written in the Vaadin shell header; page titles,
labels and YAML texts are translated.

**Workaround:** give the app class a literal title, or translate it with a `TitleSupplier`.

### A leaf of a YAML-only remote menu is refused (403)

A `RemoteMenu` pointing at a remote served only from YAML (no Java view class behind its routes)
sends the shell's own `serverSideType` with the leaf's load, and the remote refuses it.

**Workaround:** embed that remote's screens as a `MicroFrontend`, or serve them from a remote with
an `@UI` class.

### Right-to-left languages are not supported

No renderer mirrors its layout for Arabic, Hebrew, Persian or Urdu: nothing sets `dir="rtl"`, and an
RTL language gets Mateu's own words in English. The chrome speaks English, Spanish, French, German,
Portuguese and Italian. What it would take is described in
[Right-to-left languages](/java-user-manual/advanced/i18n/#right-to-left-languages).

### Redwood: light theme only

By design, the Redwood renderer has no dark mode. It ignores `@App(themeToggle = true)`, a stored dark choice
and the operating system's `prefers-color-scheme`.

**Workaround:** use the Vaadin renderer if your users need a dark theme.

### Redwood: an island's `@Toc` index only when it is the page's content

Redwood draws a `@Toc` index for an embedded island's sections when the island **is** the page's
content: the host page has no titled section of its own and embeds that one island. A page that
mixes its own sections with an island's, or embeds two islands, indexes only its own sections.

**Workaround:** give the host page the sections, or open the island's screen on its own route when
it needs its index.

### Redwood: the row buttons of a list on an ordinary page don't work

With the Redwood renderer, the row buttons of a list on an ordinary page don't work: removing leaves the row, and
editing opens an empty dialog. Lists in a crud work. A fix is planned for 3.4.

**Workaround:** edit those rows in a crud, or use the Vaadin renderer for that page.

### Primer, SLDS and UI5: ticking one added row ticks all the added ones

With the Primer, SLDS and UI5 renderers, in an editable list whose rows open in a form, ticking a row that was added and not
saved yet ticks all the added ones. Removing or moving it then removes or moves them all. It was the same in 3.3.1. A fix is
planned for 3.4.

**Workaround:** save after adding the rows, and remove or move them afterwards.

### .NET with Redwood: a list row's form has no Save button

With a .NET application and the Redwood renderer, the form of a list's row (`[DetailForm]`) opens without its
buttons (Save, Cancel, Prev and Next), so what is typed there can't be kept. It was the same in 3.3.1. A fix is planned for 3.4.

**Workaround:** edit the rows in place with `[InlineEditing]`, or use the Vaadin renderer for that page.

### .NET: `OnCancel` may not run, very rarely

If a long task is cancelled at the exact moment between two of its steps, it ends as cancelled but its `OnCancel` isn't
called. It was the same in 3.3.1. A fix is planned for 3.4.

**Workaround:** release what the task holds in a `finally` of its own work, not only in `OnCancel`.

### Java and .NET: a change to an object inside an existing row is lost

In the form of an existing row, in a crud and on an ordinary page, the fields of an object inside the row are shown
empty, and what is typed in them is lost without an error. The row's own fields are saved, and the stored object stays as
it was. In Java, on an ordinary page, 3.3.1 showed an error when the row was saved. Adding a new row works. In Python the
fields are shown empty too, but the change is stored. A fix is planned for 3.4.

**Workaround:** put the fields directly in the class of the row, or edit the object on an ordinary page of its own that a
button opens. We have seen both work in a crud with Java.

### TypeScript: an app class's `globalSearch` isn't answered

With the TypeScript backend, an app class that has a `globalSearch` method announces the search of the ⌘K palette, but the
server answers it with a 403 to everybody, so its results never appear. A fix is planned for 3.4.

**Workaround:** leave the method out until then. The palette searches the menu as before.

### Python: a button on a record's page gives its method a record with values missing

The method of a button on a record's page receives the record without the values that its user can't see, and also without
those they can see but not change; both arrive empty. A method that saves that record loses them. A fix is planned for 3.4.

**Workaround:** load the record by its id in the method and change only what you need. Saving the record with its
own Save button keeps them.

### A page's action that loads another record whose id the user can't see

Each request makes the page again, and an object whose id the user can't see doesn't say which one it is.

**.NET, Python and TypeScript**, the same as on 3.3.1: if a page's own action loads another record into a field, and the user
can't see its id, the next action receives the first record's id and hidden values with the new one's visible data. An
action that saves it would write over the first record.

**Java**, the same as on 3.3.1: when the user has edited an object whose id they can't see and a button draws the page again,
or when an action loads another one, the next action receives that object with what was typed, but without its id or any
other value they can't see. An action that needs the id must check that it isn't null before saving; otherwise JPA could
create a new record. If the field has a list that offers exactly one object like it, the action receives that one whole. If
both records show the same values to that user, it receives the one the page started with. An object whose class has no id,
on an ordinary page, also has nothing of the first one after it is edited and drawn again, or replaced by the page's own code.
The same goes for the objects in a map, an `Optional` or a field declared as `Object`.

A fix is planned for 3.4.

**Workaround:** keep something that identifies the record, and that those users may see, in a field of the page (a customer
number, for example). Set it when you load the record, and in the later action load the record again by that field. Don't
use the object that the page sends in that same request. The user can change that field, also if it is read-only, so your
application must check that this user may act on the record it loads.

### A row edited in a page's list loses the values its user can't see

On an ordinary page, a row that the user edits in place, or that the page's code changes, loses the values its user can't
see or change on the page's next action. It happens in these cases:

- **Java and TypeScript:** the user can't see the row's `id`, or its class has none.
- **.NET and Python:** the row has an `id` that the user can't see. If its class has none, the row keeps those values.

Rows that look the same to the user but hide different values lose them too, even untouched. The same happened on 3.3.1,
where in .NET, Python and TypeScript every row of such a list lost them, also the untouched ones. Saving a record in a crud
isn't affected.

**Workaround:** give the rows an `id` the user can see, or set those values on the server in the action.

### Java: a wizard step that replaces an object whose class has no id

New in 3.3.2. In a wizard, if a step starts with a filled object whose class has no id, and the step's own code replaces it
with another, the new object receives the values of the first one that the user can't see or change. Objects with an id, and
steps that start blank, aren't affected. An object or a row without an id that is only edited keeps those values. A fix is planned for 3.4.

**Workaround:** in a wizard, if a step's own code replaces an object whose class has no id, set all its hidden and locked
fields again on the server in the final action, before you save it. If you look them up by something the user can edit, check
that this user may act on that record. Giving the class an id also avoids it.

### A save can give a replaced row the hidden values of the row it replaced

This happens when all of these are true: the code of a record form replaces a row of a list with another one, the user can't
see an `id` for the row, and the user, who has some of the row's fields hidden or locked, then saves. The new row is stored
with the hidden and locked values of the row it replaced, including its `id` if that's hidden.

- **In Java this isn't new:** 3.3.1 mixed the rows whenever the form's code replaced, removed or moved them, even with an
  `id` the user could see. 3.3.2 fixes that except for this case.
- **In .NET and Python** it already happened with rows whose class has no `id`, and there removing or moving rows mixed them
  too, which 3.3.2 fixes.
- **It's new in 3.3.2** in .NET and Python when the class has an `id` that the user can't see, and in TypeScript whether it
  has one or not: before, every row of the list lost its hidden values.

The same happens when two rows look the same to that user and the form's code swaps them, or replaces one with another that
looks the same. Users who can see and change every field of the row aren't affected. Neither are rows that the code adds at
the end, removes or changes in place.

In .NET and Python it also happens on an ordinary page, with rows whose class has no `id`: the page's next action receives
the replaced row like that. It was the same in 3.3.1.

A fix is planned for 3.4.

**Workaround:** show the row's `id` in the list; if the class has none, give it one. The new row's other hidden fields then
arrive empty, so set them in the save. If you can't show it, set all the hidden and locked fields of the replaced rows again
in the code that saves, the `id` included. Don't use the `id` that arrives to find the row: it can be the replaced row's.
On an ordinary page, set them in the action that receives the rows.

### Java with JPA: a change to a related record isn't saved without a cascade

If a relation has no cascade, the related record's own fields can be edited in the form, but the change isn't saved,
although Mateu says it is. It was the same in 3.3.1.

**Workaround:** if the relation is only to be shown, mark it `@ReadOnly`; it can't then be chosen in that form. We have
checked this with the Vaadin renderer.

From 3.3.2, with the cascade `MERGE`, the change is saved to the related record, so editing a customer's name inside one
order changes it for every order.

### Java: the edit form of a record with a visible `UUID` field doesn't open

In a crud, if a visible field is a `UUID`, directly on the record or inside one of its objects, the edit form doesn't open;
it gives an error. It was the same in 3.3.1. A fix is planned for 3.4.

### Java: in a page's action, an object with a blank id loses a value the user can't see

In an action of an ordinary page, an object inside it that comes with a blank id loses its id, and a value in it that the
user can't see goes back to the class's default. An action that stores that object would lose the value. It was the same in
3.3.1. Saving a record in a crud isn't affected. In .NET, Python and TypeScript the object keeps its id and the value.

### Lists whose rows are of different classes, when the list doesn't declare a class they share

- **Java, a list declared as `Object` or as an interface:** in a save, if the rows are of different classes, only an edit of one row is
  accepted; adding, removing, moving or editing several at once is refused. On an ordinary page nothing is refused: a list
  declared as `Object` gives the action the rows as they were sent, and one declared as an interface arrives empty. In 3.3.1
  it was the same on a page.
- **.NET, a list declared as an interface or an abstract class:** a new row that a user adds isn't stored, and there is no
  message, if the rows already there are of different classes or there are none: Mateu can't tell which class to create.
  Moving, editing and removing rows works. In 3.3.1 those changes weren't stored either.
- **.NET and TypeScript, a list declared as `object` (`Object` in TypeScript):** the browser doesn't get the fields of the
  rows, so Mateu can't know which one was removed. This happens with rows of one class too.
  - Saving the record after removing or moving a row is refused with "The rows of … can't be told apart", and nothing is
    stored. It can also be refused after adding one. In 3.3.1 those rows were stored empty on every save.
  - In TypeScript, a new row that is accepted is stored without what was typed in it.
  - On an ordinary page nothing is refused. After a row is removed, the page's action doesn't receive the right rows: in .NET,
    if they are all of one class, it can receive the list without its last row instead of the one removed; otherwise the rows
    come without their data. Don't store that list from the action.

**Workaround:** declare the list with the class of its rows, or with a parent class that has the fields they share.

### An added row can take the hidden values of a removed one, with a client that isn't updated

In a list whose rows have no `id` the user can see, a client that gives an added row the number (`_rowNumber`) of a removed
one, or no number, can make the server take it for the removed one. The added row is then saved with the values of the
removed one that the user can't see or change. The mobile apps built with 3.3.1 or earlier can do it, when a user removes
the last row and adds another in the same edit. The web renderers and the mobile apps built with 3.3.2 don't.

**Workaround:** publish your mobile app again with 3.3.2, or give the rows an `id` the user can see. If you wrote your own
client, give each added row a text of its own as its `_rowNumber` (`new-` and something random), and don't number the others
again after a removal.

### An added row can keep what the first row had in fields that no form shows

If a user removes all the rows of a list and adds one, in the same edit, the added row can keep values of the old first row
in fields that the request doesn't send. With the web renderers and the mobile apps built with 3.3.2, they are never values
hidden from that user. A fix is planned for 3.4.

**Workaround:** save after removing the rows, and add the new one afterwards.

### An application shell restricted only in the routes file is drawn at an open page beside it

If `access:` is only on the shell's route in `routes.yaml`, and a page declared beside it has none, that page is open and
draws the shell.

**Workaround:** put `access:` at the root of the shell's own file. See
[Permissions in YAML](/define/yaml/permissions/).

### Java with JPA: the form of an entity with a visible `Set<String>` collection doesn't open

The form of an entity with a visible `@ElementCollection Set<String>` doesn't open; it gives an error. It was the same in
3.0.29 and 3.3.1. A fix is planned for 3.4.

### A related record sent with only part of its fields is emptied of the rest

This is about clients that send requests themselves. When a client points a field to another record by its `id` and
leaves out some of its fields:

- **Java with JPA**, when the relation has the cascade `MERGE`: what is missing is emptied in the related record.
- **.NET, Python and TypeScript**: your `Save` gets the related object with the default values of its class in what is missing.
  If your code stores that object too, and not only its `id`, those values replace the stored ones.

It was the same in Java in 3.3.1.

**Workaround:** send all the fields of the related record. In Java, an option supplier on the field that offers that record
is enough too. In .NET, Python and TypeScript, you can also store only the `id` of the related object.

### React Native: what is typed while an answer is on its way can be lost

If the user types in a field while the server is still answering an earlier action, the answer can put back the
value that was there. The Vaadin and Redwood renderers keep what was typed. It will be looked at for 3.4.

**Workaround:** none in the application; the user has to type it again once the answer is there.

### React Native: push to a closed phone needs your FCM and APNs credentials

A suspended or closed Mateu app is reached by a remote push
([Push notifications to phones](/deploy/push-notifications/)). The phone gets its push token
through Google's FCM and Apple's APNs, and those credentials belong to the owner of the store
accounts: a Firebase `google-services.json` with its FCM V1 key, and an APNs key. A build without
them works, but gets no token, so it shows only the notifications the app posts itself while it is
still running. The same applies to the published Mateu app until a store build that carries the
credentials is released: an over-the-air update cannot add them.

A push only goes out for an `inbox` message to a signed-in user, or for `PushNotifications.send`. A
task that ends, or a `LiveNotifications` change, while the app is away produces no push of its own.

**Workaround:** add the credentials as described in
[Publishing › Push notifications](/deploy/mobile-app-stores/#push-notifications-fcm-and-apns-credentials).
Until then the bell catches up as soon as the app is back in front, so keep what matters in the
inbox.

### Keyboard shortcuts on phones and tablets, and a camera on the desktop

The React Native app answers `@Action(shortcut)`, `@Tab(shortcut)`, `@AppShortcut(key)` and an
`ActionPanel`'s shortcut only in its web build (react-native-web). On iOS and Android, a hardware
keyboard attached to the device does nothing: React Native gives an Expo app no key events (they are
an experimental Android flag, off by default, sent only to the focused view), so there is no key to
match. The access keys mode (`@App(accessKeys)`) is not offered there either.

The IntelliJ plugin takes a `@PhotoCapture` picture from a file, not from a webcam. No
permissively licensed webcam library for Java is pure Java: every one ships native binaries (and the
best known, webcam-capture, is unmaintained and has no Apple silicon build). On macOS a plugin also
cannot declare the camera permission the host app would need.

**Workaround:** on a phone, use the quick-launch codes in the drawer for app shortcuts and the
screen's own buttons and tabs. On the desktop, take the photo with the system camera app and pick
the file.

## .NET and Python servers

In 3.0 the .NET and Python servers are **supported with documented gaps**
([what that means](/reference/support-policy/#how-mature-each-part-is-in-30)). They emit the same
wire as Java for the features they support, held to the conformance corpus with empty
allow-lists. The gaps documented before 3.0 GA — the static-bundle exporter, `@App(backLink)`, a
YAML definition's `actions:`, `HeroSearch` with a separate filters type, `@Inline` nested forms, .NET
length/pattern validation, the fluent listing's grid options, page breadcrumbs and the rest — are
closed ([what the ports closed](/reference/parity/#what-the-ports-closed-for-30-ga)). What a port
still cannot declare is listed in [What is still Java-only](/reference/parity/#what-is-still-java-only);
the port idioms (the same screen reached another way) are in
[Port idioms](/reference/parity/#port-idioms-same-wire-different-declaration).

Listing filters (ranges, multi-select) are applied in memory in both ports by default; override
`find` (it receives the typed criteria) to push them to your database.

## Tooling

- **Spring Boot 3 is not supported, by decision**: the 3.x line has had no open-source support
  since 30 June 2026 (Spring recommends 4.0.x or 4.1.x), so the Spring adapters are built and tested
  against Spring Boot 4 only. Upgrade to Boot 4 (why, and how: [Prerequisites](/java-create-your-project/prerequisites/)).
- **The IntelliJ plugin supports IntelliJ IDEA 2025.2 and later** (build `252` on, no upper bound).
  Each build is checked by the JetBrains plugin verifier against 2025.2, 2025.3, 2026.1, 2026.2 and
  2026.3; a later line installs, and joins that list once it ships.
- **The desktop app is built on IntelliJ IDEA Open Source 2026.3.** Apps installed from 3.0-beta.53
  or earlier (on IntelliJ IDEA Community 2025.2) ask to be reinstalled once, and cannot update in
  place. Settings and the list of UIs are kept. See [Updates](/native/desktop-app/#updates).
- **On Linux and Windows the IDE launcher files inside the desktop app's folder keep IntelliJ's
  names** (`bin/idea.sh`, `bin/idea64.exe`): the launchers you open (`mateu.sh` / `mateu.bat`, the
  shortcuts, the `.desktop` entry) carry Mateu's name, start without IntelliJ's splash screen, and
  Help ▸ About names the app. Opening a `mateu://` link on Windows while the app is closed still
  shows IntelliJ's splash.
- **The Figma pipeline, the visual editor and the VS Code extension are previews**: they are not
  covered by the stability promise (see
  [How mature each part is](/reference/support-policy/#how-mature-each-part-is-in-30)).
- **The phone and desktop apps do not offer `redirect` sign-in providers** (a login page of the host
  framework: Spring `oauth2Login` for GitHub/Facebook/X/Apple, SAML, form login), even when they list
  `mobile`/`desktop`: that login ends in a session cookie in the system browser, never a token the app
  can send. **Workaround:** declare the provider as `oidc` with a native client of its own (Google,
  Microsoft), or broker it through an OIDC IdP the apps sign in to (Keycloak, Auth0, Okta…) — see
  [Sign-in providers](/deploy/sign-in/).
- **Signing out in the desktop app does not end the provider's browser session**: the refresh token is
  revoked and deleted, but the provider's cookie in your browser stays, so the next sign-in may not
  ask for a password. **Workaround:** sign out at the provider's page too on a shared computer.
- **The Windows desktop installer is not code-signed**, so SmartScreen warns on its first run
  ("Windows protected your PC"). **Workaround:** check the download against the release page, then
  **More info ▸ Run anyway** — see [Installing on Windows](/native/desktop-app/#windows).
