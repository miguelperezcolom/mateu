# Mateu developer tools (browser extension)

A **Mateu** tab in the developer tools of Chrome, Edge and Firefox, for any page drawn by Mateu 3.4 or later.

- **Components**: the tree of what is on the page. Choose one there, with the picker or in the Elements panel, and see its
  type, its id and its **metadata**: the JSON that says what to draw.
- **Data**: the values, apart from the metadata. The app's own, and those of each view on the page, with what the last answer
  changed. In Mateu a view holds the data, not each component; a field also shows its value in Components.
- **Behaviour**: what each view does. What starts by itself, its actions and flows, rules, validations and data sources, each
  with its JSON and a link to the last time it ran.
- **YAML**, in Components: the chosen component, or the whole view, as a definition file for `specs/ui`, to copy or download.
  See [below](#a-screen-as-yaml).
- **Actions**: one line per request to Mateu (route, action, status, duration, size), with what was sent and answered.
  Filter, clear, copy as JSON.

With the Vaadin renderers the values are those **on the page now**, also what the user has typed, and they can be **edited**:
click a value of the data or the metadata. Mateu's own schema (`schema/wire.json`, the same file as
`backend/shared/uidl/wire-schema.json`) says which values fit.

- An edited **state** goes to the server with the next action, like something typed. Editing sends nothing by itself.
- Edited **metadata** change only what this browser draws, until the page is loaded again. **Undo changes** puts all back.
- A value that hides a credential cannot be edited. The server must validate what it receives, as always.

Nothing leaves the browser by way of this extension.

## A screen as YAML

The JSON of the page is turned back into the YAML that would draw it, by Mateu's own schema of the definitions
(`schema/specs.json`, the same file as `backend/shared/uidl/specs-schema.json`). It holds what is drawn: the layout, the fields,
the listings, and the actions and flows that run in the browser. What cannot be in it is said above the file:

- the code of the actions that run on the server, and the rules, which stay in the class;
- the values of the fields: the route gives them, in its `state` or its `data`;
- the menu and the header of the app: export the views inside it;
- what the server had already worked out: a page template is there as the layout it gave, a text as it was translated.

## Install by hand

There is nothing to build: the extension is this folder.

**Chrome or Edge** (116 or later)

1. Open `chrome://extensions` (`edge://extensions` in Edge) and turn on **Developer mode**.
2. **Load unpacked**, and choose this folder.
3. Open a Mateu page, open the developer tools and choose the **Mateu** tab (it may be under `»`).

After changing a file, or pulling a new version, press the reload arrow of the extension there and open the developer tools again.

**Firefox** (142 or later)

1. Open `about:debugging#/runtime/this-firefox`.
2. **Load Temporary Add-on…**, and choose the `manifest.json` of this folder.
3. Open the developer tools on a Mateu page and choose the **Mateu** tab.

Firefox forgets a temporary add-on when it closes: it has to be loaded again.

## How sure the JSON is

A page does not say which JSON each element was painted from, only its type and, often, its id. The panel says how it got there:

| It says | When |
|---|---|
| Certain | The id is on one component only, or it is the only component of its type in that part of its view |
| By position | It has no id, or a repeated one: there are as many elements as components, and they are taken in order |
| Not certain | The numbers differ (a list paints one component once per row): the candidates are shown, none is chosen |
| No JSON | The answer that drew it was not recorded, or the browser drew it by itself |

The Vaadin renderers (Lumo and Aura) mark each view on the page. Primer, UI5, SLDS and Redwood do not, so there more
components are "by position". Redwood also marks fewer components: some fields are drawn without a mark and are not in the
tree, though their values are in **Data**. The pages it draws whole (a listing, for example) carry no mark at all: the tree
is then the JSON the page was given for that screen, and its lines cannot be shown in the page.

## What it does not see

- Requests made before the developer tools were opened. **Reload page** opens the page again as a new visit. (With the Vaadin
  renderers the components and their data are read from the page itself, without reloading.)
- With Primer, UI5, SLDS and Redwood, what the user has typed: it shows what the server sent last, and cannot be edited.
- A REST call the browser makes by itself is declared in Behaviour, but is not in Actions.
- A stream (`/sse/`) until it ends.
- What is inside an `<iframe>`. Its requests are listed, its components are not.
- The rows a screen of a static app asks a REST service for. The screens themselves are read from the `manifest.json` the page
  loads at the start (asked of the browser again, which keeps a copy), and are in Actions as “static bundle”.
- An answer given offline.

## Privacy

- No analytics, no remote code, no storage: closing the developer tools forgets everything.
- Credentials are taken out **before** a request is kept, so they cannot be shown, found or copied: values under names such as
  `password`, `token`, `authorization`, `cookie` or `apiKey`, those of password fields whatever their name, tokens inside texts,
  and what is typed to confirm who the user is. No header is read. Files sent are not kept.
- Everything else is shown as it travels, **personal data included**. Look at what you copy before you share it. A secret under
  an ordinary name (`code2: "…"`) cannot be recognised.

## Permissions

None are asked for: no hosts, no tabs, no storage, no content script.

| What it uses | What for |
|---|---|
| `devtools_page` | The tab. It works only on the page whose developer tools are open |
| `devtools.network` | The requests to `/mateu/v3/…` and their answers. Any other is passed over by its url |
| `devtools.inspectedWindow.eval` | Runs `page/agent.js` in the page: reads `data-mateu-type` and `data-mateu-id`, draws the highlight, picks |

## The code

Plain JavaScript modules, no dependencies.

| File | |
|---|---|
| `core/requests.js` | What a Mateu request is, and reading it |
| `core/redact.js` | Taking credentials out |
| `core/model.js` | What the server has sent for each view |
| `core/match.js` | From an element to its JSON |
| `page/agent.js` | The only code that runs in the page |
| `recorder.js`, `devtools.js` | The recording, from the moment the developer tools open |
| `panel/` | The tab. What comes from outside is always written as text |

```sh
npm test                                  # the pure parts (Node 22 or later)
npx web-ext lint --ignore-files test      # Firefox's checks
```
