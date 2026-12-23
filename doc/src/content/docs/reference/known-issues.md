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

### Java and .NET: a change to an object inside an existing row is lost

In the form of an existing row, in a crud and on an ordinary page, the fields of an object inside the row are shown
empty, and what is typed in them is lost without an error. The row's own fields are saved, and the stored object stays as
it was. In Java, on an ordinary page, 3.3.1 showed an error when the row was saved. Adding a new row works. In Python the
fields are shown empty too, but the change is stored. A fix is planned for 3.4.

**Workaround:** put the fields directly in the class of the row, or edit the object on an ordinary page of its own that a
button opens. We have seen both work in a crud with Java.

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

### Java: a row edited in a page's list loses the values its user can't see

On an ordinary page, a row edited in place in a list loses the values its user can't see or change on the page's next
action, when the user can't see the row's id or its class has none. Rows that look the same to the user but hide different
values lose them too, even untouched. The same happened on 3.3.1. Saving a record in a crud isn't affected.

**Workaround:** give the rows an id the user can see, or set those values on the server in the action.

### Java: a wizard step that replaces an object whose class has no id

New in 3.3.2. In a wizard, if a step starts with a filled object whose class has no id, and the step's own code replaces it
with another, the new object receives the values of the first one that the user can't see or change. Objects with an id, and
steps that start blank, aren't affected. An object or a row without an id that is only edited keeps those values. A fix is planned for 3.4.

**Workaround:** in a wizard, if a step's own code replaces an object whose class has no id, set all its hidden and locked
fields again on the server in the final action, before you save it. If you look them up by something the user can edit, check
that this user may act on that record. Giving the class an id also avoids it.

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

### Java: rows of different classes in a list of `Object` or of an interface can't be added or removed

In a save, a list declared as `Object` or as an interface can't have rows added or removed if its rows are of different
classes.

**Workaround:** declare a parent class with the fields they share.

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
