---
title: "Offline operation on the desktop"
description: "The Mateu desktop app (and the IntelliJ plugin) works offline with the same datasets, screens and sync as the phone: an encrypted SQLite copy per UI and person, a Sync tool window and a status bar indicator."
---

:::caution[Experimental]
Offline operation is **experimental** (3.x), on the desktop as on the phone. What an app takes
offline is declared on the server — see [Offline operation and sync](/native/offline-operation/).
Nothing on this page needs a change in your app.
:::

The [desktop app](/native/desktop-app/) (and the IntelliJ plugin it is built on) works offline with
the **same** declarations as the phone: the app's `offline.yaml` (or its code twin) decides which
datasets come down, which screens work without a connection and how conflicts are settled. A UI
whose app shell says it has offline data (`AppDto.offline`) is taken offline the first time it is
opened with a connection; from then on it opens from this computer's copy even with none.

## What works

- **The screens the manifest lists**: listings (search, filters, sort and paging give the same rows
  as online — the desktop runs the same conformance corpus as the server, the web and the phone),
  record pages, create / edit / delete with the form's own validations, lookups answered from
  another dataset, and **YAML pages over REST sources** (`rest:` datasets: the page's rows, record
  and writes are answered from the copy).
- **Online, the server is always asked first.** A covered screen is answered on this computer only
  when the connection is known to be down, or when the request fails as a connection failure or a
  timeout. Any other action on such a screen answers *Needs a connection* — unless it declares
  `@Action(offline = QUEUE)`.
- **Actions kept for later (`@Action(offline = QUEUE)`)**: an action that cannot reach the server
  is kept in the same log as the record changes (*Pending — it will be sent when you are back
  online.*), listed in the Sync tool window with its screen and label, and sent by the sync in the
  order it was made — after a record created before it, so it can refer to it. Its first attempt
  already carries the `Idempotency-Key` the later send uses, so an answer lost on the way does not
  run it twice — unless the server restarted in between: it remembers the keys in memory. Only the signed-in owner's log takes it.
- **The sync** pushes the changes in the order they were made, each with its change id as
  `Idempotency-Key` (a retried send is never applied twice), stops at a refused change or a conflict
  the user has to decide, then pulls every Down / Both dataset. It runs when the UI opens, when the
  connection comes back (the app keeps trying the server every 15 s while it is unreachable), when
  the window gains focus, on **Sync now**, every **15 minutes** while the UI stays open (with no
  connection at that moment it waits for the next period or the reconnection), and on its own after a
  failure (30 s, doubling to 10 min).
- **Conflicts** follow the dataset's policy; `ask` (the default) opens the familiar compare-and-merge
  screen from the Sync tool window, and the decision is sent as a new change on the server's
  current version.
- **Files** in a dataset's `fileFields`: chosen offline, the file is kept on this computer and
  uploaded at the next sync with a fresh upload ticket, before the change that names it.

## What the user sees

- A **status bar indicator**: *Synced*, *Syncing…*, *N pending*, *N need attention*, or — offline —
  *Offline — data from 2 h ago* (*Connect once to download the data* before the first sync).
  Clicking it opens the **Mateu Sync** tool window.
- The **Mateu Sync** tool window: the changes waiting to be sent, the ones that need attention (the
  server's message, **Try again**, **Discard**, **Resolve** for a conflict), the data kept on this
  computer per dataset with its last sync, and **Sync now**.
- Records changed on this computer and not yet accepted by the server say **Not synced** after their
  link in the listings (with a tooltip), as on the web and the phone.
- Every text is in the six chrome languages (en, es, fr, de, pt, it), following the app's language.

## Where the data lives

One SQLite database per UI **and** per person, in the IDE's configuration folder:
`<config>/mateu-offline/<hub entry>/<person>.db`. The person is a digest of the issuer, subject and
tenant of the signed-in account (read off the access token, or off the sign-in's id token when the
access token does not say), so another person signing in on the
same computer never sees the first one's data, and the file names carry no identity.

- **Encryption at rest**: every value stored — each record, its server copy, each pending change,
  each setting — is encrypted with AES-256-GCM under a random 32-byte key kept in the operating
  system's credential store (macOS Keychain, KWallet / Secret Service, KeePass — the IDE's password
  safe), never next to the file. Indexed values are stored as keyed hashes. Dataset names and record
  keys are not encrypted.
- **Sign-out** closes the database (it stays, locked, until the same person signs in again);
  datasets declared `wipeOnSignOut` are deleted (if they can't be, the session ends all the same and a
  notification says so). Every open screen of the UI is closed too. The app
  asks first when there are changes not sent yet, or unsaved data in the forms it keeps track of
  (`@ConfirmOnNavigationIfDirty`). The sign-out after a time of inactivity does not ask.
- **Changes that belong to nobody** — made before sign-in was set up, or in the copy that people whose
  tokens name nobody shared in earlier versions — are never sent. The **Mateu Sync** tool window says how
  many there are and lets you **Discard** them; they cannot be recovered.
- **Removing the UI** from *My UIs* deletes its databases, files and keys, for every person.
- Logs carry ids and counts, never values.

:::caution[A shared computer]
The key lives in the operating-system account's credential store: anyone who can sign in to that
account can open the app and its offline data. Do not use offline operation on a computer shared
by several people under one account.
:::

## Known gaps

- When neither the access token nor the sign-in's id token names the person, the UI works online only, as
  on the web, and the app says so. An OpenID Connect provider issues an id token when the sign-in asks for
  the `openid` scope, which is there by default; a provider that only does OAuth (GitHub) issues none.
- A token entered by hand that names nobody counts as a person of its own: with another token, the changes
  made with the first one wait until it is entered again.
- Two windows of the app on the same UI share the sign-in: signing out in one does not close the screens
  open in the other. That window sends nothing more, says so, and offers to start again; it works on if
  the same person signs in again.
- `wifiOnly` datasets are downloaded on any network (a desktop is treated as unmetered).
- Only the screens the server lists work offline; any other action shows *Needs a connection*
  (or is kept for later when it declares `offline = QUEUE`).
