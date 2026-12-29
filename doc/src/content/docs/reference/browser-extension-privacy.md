---
title: Privacy policy of the browser extension
description: The Mateu browser extension collects nothing and sends nothing.
---

*Last changed: 29 December 2026. It applies to the “Mateu developer tools” extension for Chrome, Edge and Firefox.*

**The extension collects no data and sends none to anybody.** It has no analytics, no accounts and no server.

- **What it reads.** Only while its tab or the developer tools are open, and only on the page they are open on: the
  components drawn by Mateu, and the requests between that page and its own Mateu server. In an app exported as static
  files, it also reads the app's own `manifest.json` again, from the address the page got it from.
- **Where it stays.** In the memory of the developer tools. It is gone when you close them. Nothing is written to disk.
- **Credentials.** Values that look like a password, a token or another credential are taken out before anything is kept.
  Request headers are never read. A credential under an ordinary name cannot be recognised.
- **What leaves it.** Only what you copy or download yourself. That can hold personal data of the app you are looking at:
  check it before you share it.
- **Changes to the page.** Only when you edit a value. An edited value goes to the app's own server with the next action,
  as if you had typed it.
- **Permissions.** It asks for none.

Questions: [open an issue](https://github.com/miguelperezcolom/mateu/issues).
