---
title: Browser extension
description: A Mateu tab in the developer tools of Chrome, Edge and Firefox, with the JSON behind each component, the data of each view and every request.
---

The Mateu extension adds a **Mateu** tab to the browser's developer tools. Open it on any page drawn by Mateu to see what
the server sent, what the page holds and what each action does.

**[Install it from the Chrome Web Store](https://chromewebstore.google.com/detail/mateu-developer-tools/jgcncabldamfmfpjgoodiceemjjbcjhk)**. Edge can install it from there too.

:::note[Preview]
Version 0.1. It is not in the stores of Edge and Firefox yet.
:::

| Tab | What it shows |
|---|---|
| **Components** | The page as a tree. Choose a component there, in the page or in the Elements panel, and see its JSON |
| **Data** | The state and the data of the app and of each view, apart from the metadata |
| **Behaviour** | What each view does: triggers, actions and flows, rules, validations and data sources |
| **Actions** | Each request to Mateu, with what was sent and what was answered |

A component or a view can be copied as JSON, or as a [YAML definition](/define/yaml/quickstart/) to start a file from.

## What works with each design system

| | Vaadin (Lumo, Aura) | Primer, UI5, SLDS | Redwood |
|---|---|---|---|
| Components and their JSON | Yes | Yes, more of them matched by position | Yes, but some are not marked in the page |
| Values the user has typed | Yes | No, the last ones the server sent | No, the last ones the server sent |
| Edit data and metadata | Yes, only in this browser | No | No |

Apps exported as [static files](/deploy/static-bundle/) work too. The rows their screens ask a REST service for are not shown.

## What it does not show

- Credentials. Passwords, tokens and similar values are replaced by “••• hidden” before anything is kept.
- What is inside an `<iframe>`.
- The requests made before the developer tools were opened. Press **Reload page** to see them.

Everything it shows had already reached the browser. A value the user must not see must not be sent:
[the back end decides that](/deploy/who-secures-what/).

## Privacy

See the [privacy policy of the extension](/reference/browser-extension-privacy/).
