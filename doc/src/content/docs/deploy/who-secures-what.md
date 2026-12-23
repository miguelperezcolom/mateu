---
title: What Mateu secures and what your application secures
description: Mateu is the UI. It helps with security, and your application is responsible for it. Where the line is.
---

**Mateu is the UI. It helps with security; your application is responsible for it.** That is: who may come in, and what each person may do.

| | Who does it |
|---|---|
| Asking for a sign-in, and checking the token | **Your application**, with your framework's security. [One recipe per framework](/deploy/sign-in/#ask-for-a-sign-in) |
| Deciding who may do what | **Your application.** You say it with a role on the page, the field or the action |
| Enforcing those roles, on every call | **Mateu**, on the server |
| Deciding whose data somebody may see | **Your application**, in the store or the service that returns it |
| Showing the sign-in, sending the token, renewing it | **Mateu** |
| Not believing the browser about what the page drew as locked | **Mateu** |

## What your application does

- **Requires a sign-in.** Mateu does not: a UI with no rule in front of it is open to anybody. Add the
  [recipe](/deploy/sign-in/#ask-for-a-sign-in) and [check it](/deploy/sign-in/#check-your-application-in-a-minute).
- **Puts a role on every class a request can open**: each page, each crud and its record class, each page a dialog
  shows, and the button that opens that dialog. A role on the UI (or app) class protects only that class, and a role
  on a menu entry does not protect the page it opens. [Give permissions](/deploy/sign-in/#give-permissions).
- **Does not decide by the address**: a rule on the URL path does not say who may use a page or a UI.
- **Checks whose data it is.** A store or a service that receives an id decides whether the caller may see that record.
  A role says that somebody may use the page of invoices, not which invoices.
- **Protects its own endpoints**, the ones that are not Mateu's.

## What Mateu does

- **Enforces the roles you declare**, where you declare them, on the server and on every call: opening the page,
  running an action, sending a field. What somebody may not see is not sent to the browser. [How it works](/java-user-manual/advanced/security/).
- **Keeps the server's value of what the user cannot edit**, for the calls the server makes for a page, the conditions
  of its buttons and the lists inside it, whatever the browser sends.
- **Runs only what the page offers**: an action or a type that the application does not expose is refused.
- **Refuses what other sites could send with your user's cookies**: its calls only accept JSON, and cross-origin access
  is off until you list the origins.

## What Mateu does not do

- It does not decode or validate tokens. It reads the identity that your framework established. The one exception is
  a [`bff` provider](/deploy/sign-in-settings/#bff-mateus-server-is-the-oidc-client), where Mateu's server runs the
  sign-in; your framework still validates the access token.
- It does not hide a page because its path looks private.
- It does not know which records belong to whom.
- The method of an ordinary button receives the fields as the browser sent them. Before acting on something important,
  load it again from your store.
