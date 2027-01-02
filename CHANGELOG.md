# Changelog

All notable changes to Mateu. Versions follow the scheme described in
[Stability & versioning](https://mateu.io/reference/stability-and-versioning/); every release is a
git tag `vX.Y-…` and a GitHub release whose artifacts are on Maven Central under `io.mateu`.

This file starts at `v3.0-alpha.400`. For older releases, see the GitHub releases page.

## [3.13.0] - 2027-01-02
Building whole applications with Mateu — a hotel's front desk, rates, mail, a code host, a task board, an AI assistant —
and closing what was missing or wrong on the way.

**Before you upgrade:**

- **A plain enum or date in the `Filters` of a navigable listing is now one value**, as the docs said and as the other
  languages did. For several values declare a `Set<Status>`; for a range of dates, a `DateRange`.
- **A navigable listing respects `searchesOnOpening()` and `bulkBar()`.** If your class already answers `false` or `true`
  there, the listing changes to what it says.
- **A `@ListToolbarButton` that acts on rows brings the boxes to check them**, in every layout.
- **A section whose fields are all hidden is hidden too**, title included.
- **Files of a `file` field go to `/upload` as `multipart/form-data` again**, as documented. Since the change to Vaadin 25
  they went as the raw body: if you adapted your endpoint to that, go back to the one in the docs.

### Added

- A fluent tree `Grid` can start `expanded`, and its open rows stay open when the rows come again (Vaadin).
- **Review a change with `Code`**: `sideBySide` shows a difference in two columns whose lines face each other, and `notes` draw
  any component under the lines they talk about. Shift+click or Shift+Enter picks several lines, and the action gets
  `_endLine`. In the five languages. The docs have the whole screen, "Review a change". In the React renderers and Redwood too; the
  mobile app and IntelliJ show the notes under their lines, in one column (IntelliJ draws no difference and no clickable lines).
- A reference of components and supplier interfaces for Python, C#, TypeScript and Rust, in their manuals and skills, written from
  their sources.
- **A chart answers**: `Chart.actionId` runs an action when a point, a bar or a slice is pressed, with the mouse or the
  keyboard, and tells it which one.
- **The server can say which field is wrong**: `Message.invalid("email", "That email is already used")`. The field says it
  in its place, as the form's own rules do, until it is edited or the form is sent again.
- **A conversation: `MessageList` with an `input`.** Messages on each side, what each one holds (any component), its own
  buttons, an answer that appears as it is written, Stop, and files picked, dropped or pasted. It takes the height of the
  page and stays at the last message.
- **A planning board by hours**: `PlanningBoard` with `slotMinutes` puts vehicles, rooms or people against the clock of a day;
  what is at the same time goes one under another.
- `SplitLayout` with `masterLabel`: on a phone the master folds behind a button with that name. `masterWidth` is the width it
  starts with.
- **`Code`**: a file or a snippet in colour, with line numbers, Copy, the difference from another version and an action on a
  line. In Markdown, a block that says its language has its colours and a Copy button, and `- [x]` is drawn as a box.
- Markdown takes the page's values: `${state.answer}`.
- Figma UI Kit: `Code` and `Conversation`, the name and width of a side panel in `SplitView`, the hours of a
  `PlanningBoard` and the action of a `Chart`. Republish your copy of the kit to have them.
- The IntelliJ plugin does not yet do everything above: a conversation shows its messages without the box, a planning
  board by hours is drawn by days, a side panel has no name to fold behind, and a chart does not answer a press.
- `infiniteScrolling()` in a listing class, and in the list and cards layouts.
- `UICommand.focus` sends the user to a field. `@AllowCustomValue` accepts in a combobox what is typed in it.
- `@SplitCrud` on a navigable listing.
- `@NotCreatable` and `@NotDeletable` on a list field: its rows are all there are.
- `@AppContext(defaultValue = …)`, and a limit on a Kanban column.
- A tree's rows can have an action, and the tree answers to the arrow keys and Enter. Shift checks the rows in between.
- A record's page shows its banners and its own buttons.
- Java: `@UI("/orders/:id")` works outside an app on the five adapters (it was a 404): the page, its deep links and its
  actions live at `/orders/7`, and the field `id` takes the value. A literal `@UI("/orders/new")` wins.

### Changed
- A page that draws its own components and declares only a `@Title` shows that title, in the five languages. It was drawn
  nowhere. A page whose components already name it does not change.
- On a phone (Vaadin), a listing or `Crud` with no layout of its own is drawn as cards, with a "Sort by". One that is edited in
  its rows, has totals, groups or a detail per row, or declares `table`, stays a table.

### Fixed

- TypeScript: a `@ui` route with a `:parameter` (`/orders/:orderId`) answers and fills the field, instead of "Route not found".
- **Two people editing the same record in a `Crud`** (TypeScript, Rust): with a version on the record, a save over a newer one opens
  the reload/overwrite dialog, as it already did in Java, C# and Python.
- **Two people editing the same record**, in the five languages: a `@Version` in the editor of an `Editable` listing was not looked at, and
  the second save replaced the first. It opens the conflict dialog now, as in an `AutoCrud`. The save is your own, so it
  has to move the version forward; Mateu says so in the log when it stays as it was.
- (Java) `getComponentState` and the like answer the state of the request your code was handed, also when Mateu prepared
  it in two steps.
- **A listing class with capabilities** (`Navigable`, `Editable`…) draws and runs its `@Toolbar`, `@Action` and `@KPI`;
  `UICommand.runAction("search")` refreshes its rows; `@SplitCrud` is inherited.
- **The page of a record** draws a `ComponentTreeSupplier` and the buttons of a `ToolbarSupplier`, and keeps its header
  and its buttons after its own actions.
- A completed wizard shows its result and does not run again.
- Vaadin: a table with infinite scrolling could freeze the browser, asking for the same page again and again before it
  arrived.
- (Java) The list of shortcuts (`?`) names a listing's actions as their buttons do.
- React renderers and Redwood: a record of a `@SplitCrud` has a way back to its list, and in Redwood so does any record
  opened from a listing's row. A `div` `Text` is drawn as sanitized HTML, as on Vaadin.
- Vaadin: the browser's Back from a record of a split list keeps the list and its place.
- Redwood: the rows of a tree listing open and close with the arrow keys, and Shift checks a range of rows.
- **Screens in YAML**: `${state.x}` and `${data.x}` are resolved in the properties of components (`Map.position`, the texts of
  an `EmptyState`…) and in `confirmationTexts`; the `emptyStateMessage` of a `Listing` shows in every layout; `FormLayout`
  keeps to its `maxColumns`.
- **On a phone** (Vaadin): long titles wrap, a page opened from another starts at the top and Back returns to its place, a
  date refused by the server no longer opens the calendar over its message, and the theme switch shares the line of the
  application's name.
- Vaadin: a guided process has Previous and Next under each step; a listing inside a page grows with its rows (up to 60)
  instead of scrolling inside the page; a button under the fields of a form keeps its distance; a carousel has an
  accessible name.
- **Mobile app**: the fields a server's message names are marked; charts have the web's colours and answer a press; a stream
  no longer moves the screen back to the top; a record of a `@SplitCrud` has a way back to its list; HTML text is drawn
  without its tags.
- Redwood: a planning board by hours fits its stacked blocks, and its rows can be read on a phone. UI5: the values of the
  header are no longer indented on a phone. IntelliJ: the fields a server's message names are marked.
- Python and C#: a component's action id may be the method's own name (`pick_line`), not only its camelCase form.
- Python: header badges, options or a grid's page of the wrong type say what was expected; an `Option` and a page given as a
  dict are accepted.
- Web: the message of an unknown `Text` container lists the valid ones, and a `StatusList` uses the width it is given.
- React renderers, Redwood and the mobile app: `${state.x}` in the texts of components and of confirmations shows its value.
  React and the mobile app: Back keeps the place, and a guided process has Previous and Next. React: `FormLayout` keeps to its
  `maxColumns`, a carousel has an accessible name, and long titles wrap in SLDS.
- Redwood: a guided process without a primary button in its toolbar is no longer blank, yes/no fields outside a form are
  drawn, and the embedded component takes the phone layout from its own width. IntelliJ: `Code` is drawn.
- `FormField.autofocus` did nothing on Vaadin: the field now takes the focus when its page opens.
- A menu on top whose tabs do not fit shows that there are more (Vaadin).
- **Wizards**, in the five languages: the rules of a step's fields (hidden, disabled, required) apply; a hidden required
  field does not stop the step; the step's own buttons and the wizard's `@Toolbar` run; and `beforeStepNavigate` can answer
  the wizard itself, changed.
- C#: a status in a listing no longer shows `[object Object]`, and `[Hidden]` on a row's property hides its column; the KPIs of
  a listing, the badges and KPIs of a record's page and its `IToolbarSupplier` are drawn; a listing searches again after a
  button that answers only a message; `Wizard.Completion()` can answer a route or a view; errors of the browser reach the
  server's log (`client-log`).
- **C#: a list of enum values typed in a form was lost**; it is saved now.
- TypeScript, Python, Rust and C#: a listing's toolbar, options from a source with other names, enum labels and a wizard's
  title are as in Java. A `?` in a route you navigate to is a query (TypeScript, Python). A plain text is accepted where a
  component goes (TypeScript, Python).
- **On a phone**: a `@SplitCrud` shows the list or the record (in Vaadin with a way back to the same place of the list); the
  values of the header wrap instead of widening the page; in Vaadin a long `Details` summary wraps, and the list of a tree
  select stays on the screen.
- An image with an empty source shows nothing. A grid whose rows are fixed has no arrows to move them.
- React and Redwood: a number edited in a cell lines up with its header.
- An apostrophe no longer splits a word in a label ("Vehicle's driver").
- **Charts** (Vaadin, Primer, UI5 and SLDS) have a look of their own: colours that can be told apart with any colour
  blindness, in light and in dark (`--mateu-chart-1`…`-8` change them), thin lines, the page's letter, and no legend when
  there is one series. A chart as wide as the page is no longer as high as the screen: 20rem at most, unless you say a height.
- A `MatrixGrid` cell edited as a number is drawn with the thousands marks of the reader's language from 10,000 on,
  in every renderer; it is edited and saved as before.
- A cell of a `MatrixGrid` with a `selectionActionId` opens with a double click: the page no longer waits for that action.
- Numbers edited in the cells of a grid (Vaadin) line up with their header, like the ones that are only read.
- Listings (Vaadin): the room left in a table goes to the text columns whose values would be cut, instead of being shared equally with the ones that do not need it.
- **A decimal typed with a comma lost it**: `12,5` was saved as `125` in the browsers that drop it, in number fields and in
  price grids. What could be a thousands mark is marked instead of saved.
- **The second stream of a screen only drew its first piece** (`@Action(sse = true)`).
- A paste in a price grid goes to the focused cell. Unsaved prices ask before leaving.
- A field changed while its action runs asks for it once more when it ends, instead of losing the change.
- `@Hidden` with an expression hides a component too, not only a field.
- A record opened from a listing asks before leaving with unsaved changes when its class says so.
- A record whose `view` answers with another address leaves no step in the history: Back reaches the list again.
- Java: `@UI("orders")`, without its slash, is the same page as `@UI("/orders")`.
- What only looks like a tag in a title or a text (`List<String>`) is shown; it disappeared.
- A navigable listing keeps its subtitle, banners, title and groups.
- A card moved on a board goes back when its action fails. A list that a rule disables can no longer be changed.
- Shortcuts: a one-letter one leaves what is being typed alone, one repeated quickly is not taken for a loop, and ⌘ works on a
  Mac where it says `ctrl`.
- The buttons of a dialog or a drawer that an action answered with run the page's public methods. One opened inside a tab
  takes the window, not the tab.
- `hydrate()` also runs on a page opened from the menu. A `Set` of values is a field. An action's banners stay when its view
  loads again.
- On a phone a toast goes on top, a grid of cards keeps two or more in a row, and the tabs have a line of their own.
- A meter has decimals only when it needs them: `53 pts`.
- Docs and skills: the samples an AI reads are compiled in CI, and fourteen that did not compile are fixed.

## [3.12.0] - 2027-01-02
Fixes: accessibility, phones, menus, long dialogs, the visual editor and the Figma kit.

**Before you upgrade:**

- **The Mateu phone app no longer updates itself over the air.** From app 1.3.0, new versions come from the App
  Store, Google Play or, for the APK, the GitHub releases. Phones with an older version keep working with the
  code they have; **Update Mateu** takes them to the store. The same goes for a white-label app you build.

### Changed

- The icon of a menu entry is drawn in every menu: at the side, on top, in tabs, in the hamburger and in the tiles. Until
  now only the rail and the card menus drew it, and the hamburger drew the same one for every entry. UI5's tab bar
  stays text only, as Fiori's navigation is. An app that already declares icons will see them appear.
- New projects: the status of a product is a coloured chip in the listing, in every language.
- Vaadin: on a phone the page starts where the header does and a table's cells have less air at the sides, so one more
  column is in view.
- Visual editor: a row of Layers can be dragged to another place or into a container.
- Visual editor: it no longer offers properties that did nothing, and the docs no longer list them.
- Figma UI Kit: all its sample texts are in English, and its data components (boards, charts, calendars, lists and more)
  take their data in the properties panel and write it to the YAML.

### Fixed

- Redwood: an app with no logo shows its name in the header.
- Vaadin: the sections of a form written in YAML have air between them, as those of a class do.
- Figma import: the cover of the UI Kit is not written as an empty page when the screens are drawn in a copy of the kit.
- Vaadin: on a phone the app's name stays in the header when there is no logo; it disappeared. At the head of a side menu a
  long name takes a second line instead of being cut.
- Vaadin: the cards of a task queue and their own buttons are separate controls, both reachable with a screen reader; the
  button is bigger and shows its focus.
- Primer and SLDS: long words, badges, labels, tabs and page actions no longer take the page sideways on a phone.
- Primer, SLDS and UI5: on a phone, a field or a panel that spans several columns no longer leaves the next ones with no
  width. A dashboard with a set number of columns is one column there.
- Primer, SLDS and UI5: the bars of a timeline and of a planning board have black text when their colour is light.
- SLDS: "Skip to content" is seen when it has the focus; the header covered it. The side menu is a well-formed list, and the
  secondary grey reads on the grey bands.
- UI5: the texts of a hero with an image or a colour are light; they were dark on dark.
- Phone app: a number field with something that is not a number no longer shows "NaN", and a minus sign can be typed first.
- Security updates of development and phone-app dependencies (`ws`, `js-yaml`, `minimatch`, `glob`, `ua-parser-js`).
- `modalTitle` is the title of an action's confirmation when it has no other, and `itemLabelWidth` sets the width of the
  labels at the side of their fields in Vaadin, Primer and Redwood. Neither did anything.
- Vaadin, Primer, SLDS and UI5: in a long dialog only the body scrolls; its header and its buttons stay in sight. (#1244)
- The last buttons with only an icon have a name for screen readers. (#1245)
- An inbox message in an app with live updates shows one notice, not two.
- Visual editor: the routes table shows the whole route.
- Labels made from a name keep versions and codes together: `tasksV2` is "Tasks V2" and `s3Bucket` is "S3 bucket". A number
  after a word is apart in every language: `line1` is "Line 1". (#1233)
- Python: the pages of a record and of an editable view have their `pageWidth`. (#1281)
- Rust: saving and reading uploaded files no longer holds up other requests, and the inbox shows the server's local time.
- Android app: the system backup keeps the list of apps and never the saved sessions. (#1461)

## [3.11.0] - 2026-12-31
The visual editor in VS Code and IntelliJ. The one published for VS Code could not open a page.

### Changed

- Visual editor: the palette finds a component by the words people use (table, tabs, modal, dropdown, date…), and offers the
  kinds of field already set.
- Visual editor: a page written only in YAML is drawn with no warning when no app is running.
- Visual editor: an empty page offers the templates.
- Visual editor: a new component comes with something to see, and the palette leaves out what is not placed on a page.
- Visual editor: dialogs, drawers and notices are drawn as a card on the canvas, so they and their parts can be selected.
- Visual editor: names and confirmations are asked inside the editor. VS Code blocks the browser's own questions.
- Visual editor: menu entries move up and down, in and out of a group, and the header switches of the app shell can say
  "off" as well as leave it to the class.
- Visual editor: the project settings know the six renderers.
- Visual editor: ▶ Play opens a page that no route serves yet. It said "Not found".
- Visual editor: ▶ Play says when there are no routes yet.
- IntelliJ: "Run Mateu App (Live)" uses the project's Maven wrapper, the installed Maven or the one IntelliJ brings, in that order. It
  needed an installed one.
- IntelliJ: the notes of the New Project wizard fit its window.
- VS Code: a button in the tab's title bar opens a specs file in the visual editor, and another goes back to the text. It took
  "Reopen Editor With…".
- VS Code: the Mateu entries of the Explorer's menu are under "Mateu". There were two "New File…" with nothing to tell them apart.
- Visual editor: the toolbar and the side panels fit a narrow IDE window.
- Visual editor: Layers works with the keyboard alone.
- Visual editor: ▶ Play asks the running app for a screen that has both a page and a view model, so its buttons work.

### Fixed

- A new YAML project no longer warns at startup that `routes.yaml` could not be read. Its routes were served all along.
- Listing fed by a service: the columns under a group header show their values. Their cells were empty.
- With no server (the visual editor's canvas, a static UI): accordions, splits, boards, carousels, form rows and sections, details, popovers and the other containers show what they hold, a KPI is drawn, and a breadcrumb, a virtual list or a grid field with no data no longer fails, and a field with no label no longer says "undefined".
- Import from Figma: importing again keeps the pages changed by hand, and says which. It replaced them with no notice.
- Import from Figma: the entries drawn in an app's menu are its menu, and each opens the screen of that name. They were lost.
- Import from Figma: a step or a docked panel dropped outside its page template no longer breaks the page: its content is read, with a warning.
- Import from Figma: it says when an action has a text and no `actionId`, and when something is not in the piece its slot is made of.
- IntelliJ: in New › Mateu and Add Mateu Route, OK works again once the error it showed is fixed. It stayed disabled.
- Visual editor: it opens the page in VS Code again. It said "No page loaded" there, because VS Code's messages were taken
  for a stranger's.
- Visual editor: in VS Code it talks to the running app again: the canvas with its data, the class's fields and actions,
  Sync. Every request was blocked.
- Visual editor: ▶ Play with the Redwood renderer runs the app again, with the sample data of its sources. It
  answered "error 502" or an empty screen.
- Visual editor: the offline manifest opens as what it is. It was taken for a page with a component nobody knows.
- Visual editor: an environment shows the sources it changes.
- Visual editor: "Open…" puts the cursor in its box, and in an IDE its two notices no longer push the page away. Undoing it gives
  Play and the board back.
- Visual editor: a click on the text of a checkbox ticks it.
- Visual editor: the two text boxes of the AI tab can be read and written in. They were a few pixels high.
- Visual editor: a partial with no name yet, or with a name no file has, says so on the canvas. It read “Unknown metadata type”.
- Visual editor: Sync says when the app has to be running, and compares again each time it opens. With the app stopped it
  called every field missing. It counts the buttons of a form's own slot, and the actions the page declares.
- Visual editor: undo, delete and the arrow keys answer after changing a property and clicking the canvas. The click left the
  keyboard in the panel.
- Visual editor: a type or a property that Mateu does not know is said, with the right name when there is one close to it.
  It disappeared with no notice.
- Visual editor: every field of the panels has a name for screen readers.
- Visual editor: adding a trigger or a view model to a page leaves its actions, its triggers and its comments where they
  were. They moved to a place where Mateu does not read them.
- Visual editor: editing an app shell, the routes or the sources keeps `false`, empty values and comments, and route
  parameters keep their lists, objects and texts with commas.
- Visual editor: a component added inside tabs, panels, a split or a board goes to the list its parent reads.
- Visual editor: the board does not create a second screen on an address that has one, and two arrows between the same
  screens are drawn apart.
- Visual editor: **Add to page** in Sync brings the field's label and type, and puts it before the buttons.
- Visual editor: the buttons over a small selected component no longer cover its name.

## [3.10.0] - 2026-12-31
TypeScript, .NET, Python and Rust closer to what the Java backend does. Rust is still a preview.

### Added

- Browser extension (preview): a Mateu tab in the browser's developer tools, with the JSON of each component, the data of
  each view, what each view does and every request. It is in the
  [Chrome Web Store](https://chromewebstore.google.com/detail/mateu-developer-tools/jgcncabldamfmfpjgoodiceemjjbcjhk).
- Mateu Explorer: every example shows its code in Java, C#, TypeScript, Python and Rust, tested in its own language; a
  selector draws the same page with each renderer; the conformance cases can be searched and compared side by side.
- Rust: `UiCommand::announce_assertive` sends urgent updates to the assertive live region.
- Rust: `MateuBuilder::content_slot_text` supplies managed text from a local resolver.
- TypeScript: translation catalogues (`type: Translations`, `translations/<locale>.yaml`, `TranslationsSupplier`) and
  `${i18n.key}` in YAML and in code.
- TypeScript: `@editInDrawer` edits a CRUD in a drawer. An editable listing with no `view()` does so too, as in Java.
- TypeScript: the global search and the notifications of an app written in code are served, with an `InboxStore`.
- .NET and Python: `?ids=A,B` narrows any listing to those records, and `UploadEnabled` adds an Import button to one.
- .NET and Python: a `Searchable` field that holds several values. The selector adds the checked rows.
- .NET and Python: `Meta` on the index page, the `DocumentRenderer` port and `PageSetup`.
- .NET: `IValidationSupplier` and `ModelViewComponent`. Python: `Crud.can_view`.
- Rust: texts by language (`type: Translations`, `translations/<locale>.yaml`) and `${i18n.key}`, in YAML and in code.
- Rust: a YAML `layout` over a screen in code (`viewModel`).
- Rust: `edit_in_drawer` and `split_crud`, `link_to`, `#[group_action]`, draggable rows and `DropZone`.
- Rust: `GlobalSearch`, `Notifications` and `app(…, inbox = true)` with an `InboxStore`; push to phones with a `PushSender`.
- Rust: `file_upload` fields send their files to a `FileStorage`; `LocalFiles` keeps them in a folder.
- Rust: a change sent twice with the same `Idempotency-Key` is made once.
- Rust: live updates and record presence: `app(…, live_updates = true, presence = true)`, with `Live`.
- Rust: lists leave as CSV, and as Excel or PDF with a `ListingExporter`. An action can answer with a `Document`.
- Rust: wizard drafts (`Draftable`), and saved views kept on the server.
- Rust: REST sources, rows, data, options and actions in code, and menu entries of another application.
- Rust: `#[step_up]` asks the user to confirm who they are, with an authenticator app or your own provider.
- Rust: search in the header's selectors, and live reload in development (`MATEU_DEV`, off by default).

### Changed

- Rust: `has_global_search()` needs a `GlobalSearch`; `http::Request`, `RequestContext`, `ListLook` and `MenuEntry` have
  new fields, so a literal of one needs `..Default::default()`.
- Rust: the saved views of a signed-in user are kept in the memory of the server, as in Java. Use
  `.saved_views_in_browser(true)` to leave them in the browser, or give a `SavedViewStore`.
- Rust: a `List` that is `Editable` and not `Navigable` edits its rows in a drawer.

### Fixed

- Java: a link straight to a screen of a remote that has only YAML opens it; the remote was asked for the shell's own class
  and refused it.
- .NET, Python, TypeScript and Rust: a `ConfirmDialog` that an action answers with opens over the page. Python drew nothing,
  and the others put it in the place of the page.
- Python and TypeScript: a route with a parameter that shows another page under an app (`hotels/:code`) opens that page; the
  app opened inside itself.
- Rust: `defaultParams` of a route start a page written in code too.
- Rust: an action written in YAML that the server sends to another one is sent once when the request is repeated.
- Rust: `UiCommand::close_modal_with` sends its event.
- Rust: `participates_in_host_save` has no effect yet, and the server says so when it starts.
- Rust: a button keeps its `#[shortcut]` without `#[action]`.
- Vaadin: two custom elements declared the same on one page are both drawn; only the first one was.
- TypeScript: `UICommand.closeModal(event)` reaches whoever listens to the event.
- Web: text searched while a list was still loading keeps its rows; the slower first answer put the whole list back.
- TypeScript keeps an explicit YAML Form template when a route also binds a view model, including after an action.
- Python: a list of numbers, dates or UUIDs in a form keeps its values when it is saved. They were lost.
- .NET: a field emptied in the browser is emptied in the object. A number kept its old value.
- .NET and Python: a route with a parameter in `[UI]` / `@ui` (`/things/:id`) answers, and the view gets the value.
- .NET and Python: a page of your own at `<crud>/:id`, `<crud>/:id/edit` or `<crud>/new` is shown, with Back to list, Edit
  and Cancel (`NoCrudNavigation` removes them). It was ignored: if you have one, it will appear now. It follows the
  access of the record's route.
- .NET and Python: a listing whose rows come from another server (`RestListing`) keeps them. A first search could leave it
  empty.
- .NET and Python: a CRUD validates a record by its own `ValidationSupplier` when it saves it.
- Python resolves date annotations on calendar days and heatmap cells during reflection.
- Rust renders a text fallback for a content slot declared on a field or in YAML, and nothing where there is no text.
- Redwood: tabs inside a drawer or a dialog change the drawer's content, and a custom element inside one is drawn. Before,
  choosing a tab there repainted the page underneath, and the element stayed blank.
- Redwood: a primary group of buttons and a primary split button are drawn, with their menu in the same colour. Their
  whole block was missing.
- Redwood: a card draws the content beside its title, and its subtitle, once; they came out twice.
- Redwood: repainting a page that has nested tables no longer leaves an error in the console.
- Primer, SLDS and UI5: a custom element of a remote screen is loaded from the remote that sent it, and a screen embedded
  from an origin that the app's menu does not name follows the same rules as in Vaadin and Redwood: it is drawn without its
  custom code and without actions that start by themselves.

## [3.9.0] - 2026-12-28
Stability: noted bugs and updated dependencies. No new features.

### Fixed

- Java and .NET: a page with a form that holds one of its own class (a note and the one it answers), or two that
  hold each other, opens; it ran out of stack. The repeated form is not drawn, and what it holds is kept.
- Java: a page with a field declared `Object` that holds a map opens; it answered an error.
- Java: a lookup search that arrives with no parameters answers the first page of everything; it was a null pointer.
- Java: a `@Lookup` field of a nested form shows the label of its value when the page loads, not the id.
- .NET, Python, TypeScript and Rust: a lookup field of a nested form shows the label of its value when the page loads, not the id.
- Python: the lookup options of an editable view are asked of the view too, when its editor offers none.

## [3.8.0] - 2026-12-28
Screens in Rust: a fifth server for the same renderers, as a preview.

### Added

- A Rust server (**preview**): a struct is a screen, served on axum to the same renderers. Crates `mateu` and
  `mateu-macros`; manual at [mateu.io/rust-user-manual](https://mateu.io/rust-user-manual/).

## [3.7.0] - 2026-12-27
Plainer screens: colour as a background or a dot, never as a bar on the edge; rows that open wherever you click them, and a loading placeholder with the page's own shape.

### Added

- **Vaadin with Lumo.** Three optional looks for a page or an embedded app:
  `lagoon` for everyday forms, `ledger` for dense tables and `lectura` for long
  records. Set `data-mateu-look` on `html`, `mateu-ui` or `mateu-ux`. Each
  follows the existing light and dark modes and compact view.

### Changed

- No renderer draws a coloured bar on the edge of a card, a row or an event any more. A calendar event has a
  soft background of its colour, in Vaadin too, where only the bar had it; a toned row keeps its light
  background; the colour of a kanban card or of an org chart's node is a dot beside its name.
- Primer and SLDS: a click on any part of a listing's row opens its record, as in Vaadin and UI5; before, only
  its link did. Checkboxes, the row's own actions and rows being edited keep doing their job.
- Vaadin: while a page loads for the first time, its placeholder has the shape the page had the last time in
  that browser, rows or fields; a page never opened gets plain lines. Before, it was always a form's.

### Fixed

- A lookup in a nested form gets its options, at any depth, in all four backends: on a page, a record, an editable
  view and a wizard step. They come from the nested object, or else from where a field of the page gets them. A
  selector (Java, .NET and Python) opens there too. TypeScript answers a page's own lookups as well, which it did not.
- Free-form data in a page's state travels once, as it is; only declared nested forms travel by their fields too.

### Docs

- Three more rules for screens: badges only for the exception, no form over an open dialog, and no coloured
  bars on the edges. The AI plugin follows them too.

## [3.6.0] - 2026-12-27
How every page looks and behaves, reviewed in every renderer: tabs for the parts of a record, centred fields, tables that end with their rows, and Mateu's own question before unsaved changes are lost.

### Changed

- **Vaadin (Lumo and Aura).** A listing's table ends where its rows end, with the window's height as its
  limit; before, its frame always reached the bottom of the window. A listing that scrolls without end,
  or shows more than 60 rows at once, keeps the full height.
- The parts of a `MasterDetailView` are tabs under the title, in every renderer; before, they were buttons
  among the page's actions. IntelliJ, React Native and the web renderers each use their own tabs.
  In Redwood, choosing one also changed nothing; now it shows it.
- **Vaadin (Lumo and Aura).** Leaving with unsaved changes asks in Mateu's own dialog, in the app's
  language, with *Keep editing* as the safe answer; before, it was the browser's window. Closing or
  reloading the browser's tab still asks with the browser's.
- A record's fields are centred under its header. Every page type has the same side gutter and title size.
- Lumo: fields and checkboxes have a visible edge, a required field shows an asterisk, and form rows are
  closer together.
- A `ResponsiveGrid` with a set number of columns and no `stackBelow` stacks in one column when it is
  narrower than 30rem (Vaadin).
- A wizard's progress bar counts the steps its text counts ("Step 1 of 2" is half of it), in the four
  backends. The built-in *Back* and *Next* are translated like the other built-in buttons (Java).

### Fixed

- Vaadin: in a matrix on a narrow screen, a fixed column could cover part of a figure (a 12 read as a 2).
- Vaadin: after *Next* in a wizard the focus stayed on *Back*, and a second Enter went back a step.
- Lumo: long titles in a listing were cut with no sign of it; the primary button's text in dark mode had
  too little contrast.
- Vaadin: an error already corrected stayed readable to screen readers beside the later success.
- Aura: the button that closes a notification was drawn under its text.
- Vaadin: in a month's calendar an event takes a second line before it is cut, and on a phone its words are readable.
- Vaadin: the title of a Gantt or data-management page is drawn, and announced, as every page's; in a narrow
  panel of a foldout the buttons go under the title; a task's caption is no longer in a typewriter font.
- Vaadin: charts take the page's colours; in dark mode their labels could hardly be read.
- Vaadin: a dashboard panel that spans several columns takes the row where they do not fit, instead of
  widening the page.
- Vaadin calendar: a day and the events in it are separate buttons for a screen reader; the days of other
  months no longer stand out in dark mode.
- Vaadin: a form in a drawer or a dialog starts under its title, without an empty band, and its buttons end
  the line.
- React renderers (Primer, SLDS, UI5) and React Native: closing a drawer or a dialog with unsaved text asks first, whichever way it is left; answering "stay" keeps the text.
- UI5, SLDS: a question with a destructive answer starts on the safe option.
- SLDS: toasts move to the foot of the page while they would cover the field being filled in; bare buttons reach 4.5:1 on grey; table headings and "select all" stand over their columns; the list view's table joins its header.
- React renderers, React Native: a validation notice goes away once its step is put right.
- React renderers, React Native: a dashboard shows its title and its tiles fill their rows at every width.
- React renderers: a record's form is centred under its full-width header; a matrix fills its card; a page without an app around it keeps its gutter.
- UI5: no collapsible header with nothing in it; the table toolbar stays inside the page; a metric's unit stands beside its figure; the focused field's popover says the field's own error; cards keep a gutter on a phone.
- React Native on the web: toggle buttons are `button` with `aria-pressed`; one named progress bar.
- Primer, SLDS: a table that goes on to the right shows a shadow on that edge until its end; Primer: a yes/no column is centred and clear of the figures before it; SLDS: quiet borders are as light as the tables'.
- React renderers: on a phone a matrix shows whole columns, never half a figure, and keeps its first column; its layers have room for the tick only when on; a long text opens with three lines.
- UI5: the wizard's bar no longer repeats its step as a percentage; a list report names itself once ("Items (3)" over the table) and its toolbar lies on the table.
- React renderers: in a listing edited in place a column is never narrower than its editor (on a phone a date showed two digits), the editors fill their column and figures end the line.
- Redwood: text still being typed counts as an unsaved change: Escape, a click outside or a navigation asks before losing it.
- Redwood: on a phone Save, Cancel and the page's main action stay in view instead of in "…", and an app without a menu no longer shows an empty dark band at the bottom of every screen.
- Redwood: a record's form is centred under its full-width header.
- Redwood: the fields of a wizard step line up with its progress bar instead of standing in a second box; sections side by side share the size and height of their headings.
- IntelliJ: a long field label takes a second line instead of losing its required mark; a long checkbox label shows whole in its tooltip.
- Reference renderer: labels are tied to their controls, required fields are marked and the toolbar wraps on a narrow window.
- Redwood: a record's read-only values read as values under their labels instead of as outlined fields; its booleans say Yes / No, as in the listing; no empty band under a form's last field.
- Redwood: a matrix's frame ends with its last column, and each layer's row names its row ("Double room · Sold").
- Redwood: a dashboard's title, figures and panels share one left edge.
- Redwood: on a phone a matrix shows three whole days beside its row names (two at 320), the layer under the name.
- .NET: an action of a record's page that names a class without an address of its own took longer the more
  pages the application had: with some 800 pages, over a second. It takes a tenth of that.

## [3.5.0] - 2026-12-26

### Added

- **Steps that wait.** A flow's `RunAction` step can wait for its action and go on with `onSuccess` or
  `onError`. Any step can run only `when:` a condition holds; the condition is read when the step's
  turn comes, so it sees the state the action left. A failed action runs `onError` and stops the flow;
  a cancelled one (a declined confirmation or step-up, a second click, the page left) runs neither.
  The button stays busy until the flow ends. Declared in YAML, and in code in Java
  (`new Step.RunAction("save").withOnSuccess(...)`, `.when(...)`), Python (`on_success=`, `when=`), C#
  (`OnSuccess`, `When`) and TypeScript. All renderers run them: Vaadin, Aura, Primer, SLDS, UI5,
  Redwood, React Native, the IntelliJ plugin and the desktop app. See
  [Steps that wait](https://mateu.io/concepts/steps-that-wait/).
  - A condition that reads a value the page does not have is unknown, and the step is skipped. Only
    `includes`, `startsWith`, `endsWith`, `toLowerCase`, `toUpperCase`, `trim` and `Math.abs/min/max/round/floor/ceil`
    may be called. Rules, `visibleWhen:` and the other conditions keep their behaviour.
  - A flow with these keys reaches the browser as one `Flow` command. A renderer older than 3.5 ignores
    it, so that button does nothing; the server logs once per such renderer which version to upgrade to.
    Flows without these keys work as before everywhere. Renderers that run them add `flows/1` to the
    `X-Mateu-Renderer` header.
  - A server method that returns waiting steps as its answer is refused with an error that says to
    declare them on an action.
  - **IntelliJ plugin and desktop app:** a menu flow can't wait for a server action yet. If a later step
    depends on it, the flow stops before the action, nothing is sent, and the user is told.
- **Parts and listing columns that load after the page** (experimental; Java on Spring MVC with the Vaadin
  renderer, Lumo and Aura). `@Load` on a field, a section (`section = true`) or a field of a listing's row, and
  `load:` on any component or column in YAML: the page is drawn at once and each part fills in when its REST
  source, or an action of the page, answers. A part that fails shows its own error with **Retry**, and `reloadAfter`
  loads one again after an action. A column loads with one call per row or one per page of rows
  (`batchKey`). A save waits for the parts it needs, and is refused when one of them could not be loaded.
  See [Parts that load after the page](https://mateu.io/ux-patterns/parts-that-load-later/).
  - The other renderers, MCP clients and API callers get a notice in place of such a part (or of the form it
    fills, whose save is refused), and an empty column with its notice. Vaadin and Aura add `loads/1` to the
    `X-Mateu-Renderer` header.
  - Columns that load later can't be sorted, filtered, grouped, totalled or exported. The validator reports it.
- **The authoring validators check a step's `when:`** (Java, .NET, Python, TypeScript): a call the
  browser does not allow (`unsupported_condition`), and a menu flow that reads `state` or `data`, which
  are empty there (`menu_condition_reads_page`). The schemas carry `when`, `onSuccess` and `onError`.
- **The visual editor edits flows that wait**: a step's `when:` and a `RunAction`'s `onSuccess` and `onError`,
  at any depth, in a page, the app shell and the action catalogue. Steps are added, moved, taken in and out
  of a branch and removed with the mouse or the keyboard. A condition that no renderer would run says so
  while it is typed. What the editor does not know in a hand-written flow stays as written.

### Changed

- **IntelliJ plugin and desktop app: a null value counts as 0 in a numeric comparison or sum, as in the
  browser.** A button with `visibleWhen: state.discount >= 0` and a null discount is now shown. A value
  the screen does not have still counts as no number. This holds wherever the plugin evaluates an
  expression: rules, `visibleWhen` / `enabledWhen`, validation conditions, tone rules, labels, REST
  `url` / `body` templates and offline answers.
- **Redwood:** a flow of steps declared inside an island now runs in the browser; before, its id was sent
  to the server. An event trigger, or a `RunAction` in an answer, that names a declared flow now runs
  that flow in the browser too. With a drawer open, an action id that both the drawer's form and the
  page declare is the drawer's.
- **IntelliJ plugin and desktop app:** closing a drawer or dialog with its window's close button now
  really closes it (it was only hidden), and a `Navigate` that follows a `CloseOverlay` opens from the
  page underneath.

### Fixed

- **Visual editor: editing a flow no longer strips the steps it does not know.** Changing any step of a flow
  dropped `route`, `event` and `actionId` from a step of an unknown type and wrote `type: Navigate` into one
  without a type. Both are now kept as written.
- **Visual editor: an item that moves takes its comments along.** Moving a component, a step, a route or a
  menu entry to another list wrote it without its comments and its `{…}` style, and a comment above a list's
  first item stayed at the top, over whatever came first next. Every editor writes through the same code, so
  all of them had it.
- **A change to an object inside an existing row is saved (#1675).** The form of an existing row shows the fields of an
  object inside the row, and what is typed in them is stored in that row, in a crud and on an ordinary page. They were
  shown empty (Java, .NET and Python), and what was typed was lost without an error (Java and .NET).
- **A page whose route starts with the mount's own letters opens by its address.** An app at `/shop`
  with a page `/shopItems` asked the server for `/Items` when `/shop/shopItems` was opened or reloaded: the
  client took the mount off letter by letter. Mounts, public bases and the route an app was reached at are now
  taken off in whole segments only (#1661).
- **IntelliJ plugin and desktop app: the IDE no longer freezes now and then while starting.** The plugin
  built part of its window off the UI thread; it now builds it when first shown, on the UI thread.

## [3.4.0] - 2026-12-26

**Before you upgrade:**

- **Wizards:** a list or an object that the user emptied can now reach later steps as `null` or empty, where it used to
  get its initial value back. A step's code must not assume it is there.

### Added

- **Every component carries its wire type in the page: `data-mateu-type` (and `data-mateu-id`).** The
  root element a renderer paints for a component says what it is — `[data-mateu-type="Stat"]`,
  `[data-mateu-type="Gantt"][data-mateu-id="plan"]` — the same on Vaadin, Aura, Redwood, Primer, UI5
  and SLDS, whose markup otherwise differs (Lit and Vaadin elements, Oracle JET, React). One browser
  test or recording script now finds a component on every renderer. When a component's root is
  another component's root, the innermost one carries it. Redwood: a component it folds into another
  (MetricCards into a Spectra scoreboard band) is found as the one it is drawn as; the page-level
  ones (App, Page, Crud, Form, Dialog, Drawer), pages drawn by its form or list templates (buttons
  and form layouts among fields, virtual lists), folded containers (BoardLayout, Container, FullWidth)
  and micro-frontend islands are not stamped yet, nor the embedded `<mateu-ui>` component. Held by a conformance test per renderer family and by the conformance matrix (each
  gallery page's component must be found by its type on every renderer).
- **`ComparisonCard.lowerIsBetter` (experimental).** "Higher is worse" now works on every trend-bearing
  KPI: `MetricCard` and `Stat` already had it. The delta keeps its arrow and swaps its colour. Java,
  .NET and Python.
- **`*.ui.yaml` opens in the visual editor anywhere.** The VS Code extension and the IntelliJ plugin opened, and
  validated, only the YAML under `specs/ui`; a page kept next to another tool's files (`approval.ui.yaml` beside
  EventConductor's `approval.form.yaml`) is now recognised by its name.
- **Bar cells: a block on a track, for waterfalls, shares and progress (experimental).** A row field
  typed `Bar` (`new Bar(start, length, scale, tone, label)`, `Bar.percent(p)`) is drawn as a block from
  `start` to `start + length` on a scale from 0 to `scale`, in its tone, with its label as tooltip and
  accessible name. A trace's spans line up on one time axis, where they used to be drawn with block
  characters that were cut off with "…". Java, .NET, Python and TypeScript backends; Vaadin, Aura,
  Redwood, Primer, SLDS, UI5, React Native and IntelliJ. Wire: `GridColumn.dataType: "bar"`
  (conformance cases `bar-cells`, `bar-cells-search`; client corpus `conformance/client/bar-cells.json`).
- **Frozen columns in declarative listings: `@Frozen` on a row field** keeps its column in view while
  a wide table scrolls sideways — the customer of an order, the room of a booking; `@Frozen(FrozenEdge.END)`
  keeps a total or a status at the end edge. A frozen column is moved to its edge (start-frozen first,
  then the rest, then end-frozen, each in declaration order; a row's trailing action columns stay
  last), so the first start-frozen column is also the row's link. Wire `GridColumn.frozen` /
  `frozenToEnd`. Vaadin and Aura (`vaadin-grid` frozen columns; the selection and detail columns before
  them freeze too), Redwood (`oj-table` frozen edges), Primer and SLDS (sticky cells), Fiori (the
  responsive table pops columns in instead of scrolling: a frozen column is the last to go); not
  applicable on React Native (no horizontal-scroll table on a phone). .NET `[Frozen]` /
  `[Frozen(FrozenEdge.End)]`, Python `Frozen()` / `Frozen(FrozenEdge.END)`, TypeScript `@frozen()` /
  `@frozen("end")`; conformance case `listing-frozen-columns`; e2e SUT page `/frozen-orders`.
- **Listings let the user switch between table, list, cards and master/detail, and remember the
  choice.** A listing or crud declares the layouts the user may choose from with `gridLayouts()`
  (fluent `Listing.gridLayouts`, YAML `gridLayouts: [table, list, cards]`; .NET `GridLayouts()`,
  Python `grid_layouts()`, TypeScript `gridLayouts()`); `gridLayout()` — or the first one listed —
  is the default. The renderers draw a compact, accessible view switcher in the listing's toolbar;
  switching re-draws the rows already fetched, with no request, and the choice is remembered per
  listing (route + listing id) and kept in a saved view (`_gridLayout`). Vaadin, Aura, Redwood (where
  `list` now draws list items), Primer, SLDS, UI5 and the phone app. Wire: `CrudlDto.gridLayouts`; conformance case `grid-layouts`.
- **Matrix grid layers and a paged date window** (experimental). A `MatrixGrid` can declare `layers`
  (`MatrixLayer`: id, label, `editable`, `hidden`, `editor`), and each cell carries its `values` by
  layer id (`MatrixCell.ofLayers`). A cell's plain `value` is still the first layer's. The user picks the
  layers shown from toggles in the grid's toolbar, in the browser and without a round trip, and the
  choice is remembered per grid. One layer: the cells show it. Several: each row becomes one sub-row
  per layer. Edits say which layer changed: `_layer` on an immediate edit, and in batch mode each layer
  under `<gridId>_edits_<layerId>`, read with `MatrixEdits.from(rq, gridId, layerId)`.
  `windowActionId` (with `windowStart` and `windowLabel`) draws « / ». They run the action with
  `_direction` and `_windowStart`, read with `MatrixWindow.step` / `start`, and the action answers with
  the page for the new window. Vaadin, Aura, Primer, SLDS, UI5, Redwood and React Native. Java, .NET,
  Python and TypeScript, with the conformance cases `matrix-layers`, `matrix-layers-save` and
  `matrix-layers-window` and the client corpus `conformance/client/matrix-layers.json`. The IntelliJ
  plugin shows the first layer only. Docs: [Matrix grid](https://mateu.io/ux-patterns/matrix-grid/).
- **Matrix grid selection actions take parameters, a group and a confirmation.** A
  `MatrixSelectionAction` can carry fixed `parameters`, so one method serves several entries ("Move to
  season" → High, Low) and reads them with `MatrixSelection.parameter`. Actions that share a `group`
  are one menu in the Selection bar. A `confirmation` asks before running, with `{count}` as the number
  of cells selected. This works in Java, .NET, Python and TypeScript, on every renderer; on React
  Native a group's actions are buttons that name the group. Conformance case
  `matrix-selection-action-parameters`.
- **A link cloud on record pages: `ActionPanel` drawn inline.** `ActionPanel.builder().inline(true)`
  draws the panel's categories IN the page instead of behind a trigger — a record's related records
  ("Notes 3 · Payments 12 · Documents…") in up to `columns` columns (default 3, fewer on narrow
  screens down to one), populated links first and in bold with their count, empty ones dimmed, and
  with `hideUnpopulatedToggle` a **Hide empty** toggle. It is a navigation landmark with a heading per
  category; each link dispatches its action like the overlay's items, so it can open a `Dialog` or a
  `Drawer`. Experimental. Vaadin, Aura, Redwood, Primer, SLDS, UI5 and React Native; Java, .NET
  (`Inline`/`Columns`), Python (`inline`/`columns`) and TypeScript (the `ActionPanel` fluent component,
  new in that port); conformance case `action-panel-inline`.
- **A listing row opens an action panel, built for that row when it is opened.** A row action
  (`ColumnAction`) whose method returns an `ActionPanel` opens it at once over the listing (no
  trigger): everything you can do with the record in columns by category, each with its count of
  related records, populated ones first and a "hide empty" toggle. The method runs only on click, so
  the counts cost queries for that row alone, never for every row of the search. Each action of the
  panel runs as a row action of the same row (`action-on-row-<actionId>` with the row). Keyboard: the
  row's button opens it, the focus stays in the layer, Escape closes it and the focus goes back to the
  row's button. Any other action may return an `ActionPanel` too (wire: `ActionPanel.overlay`, an
  `Add` fragment). Vaadin, Aura, Redwood, Primer, SLDS, UI5 and React Native; Java, .NET, Python and
  TypeScript (the ports, which have no per-row actions, open a panel any action returns); new
  conformance case `action-panel-overlay`.
- **Row actions show counts.** `ColumnAction` gains `count` and `populated` (`withCount(3)`): the row's
  button or menu shows "Notes (3)" (capped at "25+") and emphasises populated entries, on every web
  renderer and React Native.
- **A dense mode, opt-in** (experimental): `@App(density = Density.DENSE)`, YAML `density: dense`. For staff who
  work all day on one screen: labels above short fields, smaller text, rows of about 26px, and a month of
  days in a `MatrixGrid` or a `PlanningBoard` without scrolling on a laptop. Every backend: Java, Python
  `@app(density=Density.DENSE)`, .NET `[App(Density = Density.Dense)]`, TypeScript `@app({ density: "dense" })`.
  Redwood draws it; the other renderers, a phone, a touch screen and a narrow window draw it as `COMPACT`.
- **Calendar: a year view and rolling windows.** `CalendarView.year` shows the year as twelve
  mini-months — dates with entries are marked, dates with a tone tinted — and a click on a day or a
  month drills into it. `CalendarView.rolling` shows the next `rollingDays` days from the anchor and
  `CalendarView.past` the `pastDays` days up to it (30 by default), as a strip of day cells that list
  up to three entries each and a "+N more". The switcher offers them (*Year*, *Next 30 days*, *Past 14
  days*, in the UI's language), and `Calendar.viewActionId` lets the server handle a drill-down.
  `CalendarPage` gains `rollingDays()` / `pastDays()`; its ‹ / › step by a year or by the window.
  Vaadin, Aura, Redwood, Primer, SLDS, UI5 and React Native; Java, .NET, Python and TypeScript
  backends; conformance case `calendar-views`.
- **Nine page templates composed from existing components**: record page, search with row actions, planning board page,
  availability and restrictions calendar, settings with inherited levels, admin area, worklist, report catalogue with
  scheduling, and multi-unit search with alternatives. Each has a guide, a Java demo and the same page in YAML. See
  [Page templates](https://mateu.io/ux-patterns/page-templates/).
- **npm:** the Vaadin renderer is on npm again, as `@mateu-io/vaadin`, and the TypeScript server for the first time, as
  `@mateu-io/server`. In a TypeScript project that takes the server from a clone, change `@mateu/server` to
  `@mateu-io/server` in `package.json` and in the imports. The old `mateu-vaadin` package on npm stays at `0.0.15` and
  doesn't work with 3.x.

### Changed

- **Vaadin and Aura: the left-menu shell (`MENU_ON_LEFT`) has a header over the content.** The bell,
  the theme toggle and the other header widgets used to trail the last menu entry, and the shell had
  no user menu and nothing on screen for the ⌘K palette. The header now holds a search box that opens
  the palette (⌘K, or Ctrl K outside Apple platforms) and the same widgets as the other shells,
  including the signed-in user's menu, as Redwood's global header does. On a phone it is the bar of
  the overlay menu too (☰, title, search icon, widgets), so there is still one bar.

### Fixed

- **Vaadin, money fields, text that is not an amount:** "12.3.4" was saved as 1,234.00, and pasting "12.50x" kept the previous
  amount without a word. Such a text now stays on screen, marked as wrong, and the form is not saved until it is corrected.
  Amounts are read as before in both notations ("1,234.56" and "1.234,56"), with spaces or apostrophes between groups, and
  an amount can now be pasted with its currency ("1.234,56 €") when it is the field's. Some amounts that used to be guessed
  are now asked for again: "1234,567" or "12,3456" in English, "12 3 4", and more digits than a number can hold.
- **Working offline, a value set back to what it was:** the synchronisation saved the value that had been undone. Changing a
  field, saving, putting the original back and saving again now leaves nothing to send (or only the other fields that did
  change), and the record is no longer marked as pending. If the first change was already on its way, the original is sent
  after it. Saving a form without changing anything no longer queues an empty change. In the browser and on the phone, with
  every backend.
- **Working offline, after discarding a change in conflict:** the next change to that record was still compared with the old
  values and sent with the old version, so it was reported as a conflict again, or lost. It now starts from what the
  server has. In the browser and on the phone.
- **Matrix grid: typing `-3` in a cell that takes numbers left 3**, and 3 is what was saved: the minus sign was wiped as soon as it was
  typed. The same happened in the plain number field a renderer without one of its own uses. A number left half typed (`-`,
  `1e`) is now refused with a message; before, it emptied the cell. A letter no longer opens the editor of a cell that takes
  numbers. Vaadin and Aura.
- **Matrix grid edited in batch: a value outside the limits was dropped on pressing Save, and the save said it went well.** Now the
  cell keeps it with a message saying what it takes ("Enter a value from 0 to 50"), and the save waits, with the focus back in the
  cell and a notice naming it, until the value is corrected or discarded with Escape. Cancel and going back work as before, and so does a grid that
  saves cell by cell. Vaadin and Aura.
- **Matrix grid edited in batch: a save wrote again cells that were already saved.** They stayed pending on the page, went with
  every later save and could write over what somebody else had changed since. Now a cell stops being pending when the page comes
  back showing the value that was sent. **If your save returns only a message, or your grid pages its dates, add one line:** return
  `MatrixEdits.accepted(rq, "stock")` with the answer (or `MatrixEdits.accepted("stock", layer, stored)` when only some cells were
  stored); without it those cells are still sent again. What is edited again while the save is on its way stays pending, and what is
  being typed when the answer comes is no longer lost. `accepted` is in the Java backend; both parts work in Vaadin and Aura.
- **Matrix grid, keyboard:** in a grid without selection, Enter after an edit lost the focus when the cell below could not be edited
  (a layer that is only read), and the arrows did not reach those cells. Enter now goes to the next cell of the column that can be
  edited, or stays in the same one when there is none, and the arrows reach every cell. Vaadin and Aura.
- **Matrix grid, large grids edited in batch:** the more rows a grid had, the slower each change was, because every cell went over
  the pending edits of the whole grid again. They are now read once per drawing. Vaadin and Aura.
- **CSV import, files that aren't well written.** A row with more values than columns (`B,9,25`) is reported instead of being
  imported without the last ones, and a quote that is never closed stops the import with its line instead of taking the rest of
  the file into one cell. A quote inside a value (`24"`) is part of it, and problems name the line of the file, empty lines
  included. Rows that leave out their last empty cells are still valid.
- **CSV import, yes and no.** `yes`, `1` or a typo such as `tru` were imported as false, with no warning. The usual ways of
  writing them are read now (`true`/`false`, `yes`/`no`, `1`/`0`, `on`/`off`, and what a spreadsheet writes in Spanish, French,
  German, Portuguese or Italian), and any other word is reported with its line and column.
- **CSV import, decimals just outside the limits.** With `@Min(0)` and `@Max(10)`, 10.01 and -0.01 were imported: the check cut
  the decimals off. They are reported now, and 10.00 is still valid.
- **CSV import, two columns with the same header.** Each one keeps its own values: with `name,name` sent to two different
  fields, both got the values of the first column. "Columns left out" counts the second one too.
- **CSV import, two columns for one field.** With the headers `name,surname` both went to `name`, and every row kept the
  surname. A column with the name of a field now has it for itself, two that only look like the same field are left for the
  user to choose, and two columns set to the same field are refused, naming them, before anything is imported.
- **A number that a whole-number field can't hold is refused, never saved as another one.** 2147483648 in an `int` was saved as
  0 with "Item saved successfully"; 3.75 lost its fraction, a `short` could get another number, and the row of a list could be
  left out. Now nothing is saved and the message names the field, or the list and the row: "Lines 2 · Quantity: Must be a whole
  number between -2147483648 and 2147483647" (in Spanish, French, German, Portuguese and Italian too). It holds for `int`,
  `long`, `short`, `byte` and `BigInteger`, in forms, rows, actions, wizards and changes made offline. An address (`?units=…`)
  with such a number opens the page without it. Vaadin's own whole-number field never sends a decimal:
  typing 3.75 puts back, on leaving the field, the number it had.
- **Wizards, a field the user empties stays empty.** A field with an initial value got it back as soon as the wizard moved
  to another step, and the completion action received the value that the user had removed. A number, a date, an optional
  value or a field inside a nested object, going forward or back. A step not visited yet still has its initial values.
- **TypeScript:** a crud declared `@inlineEditing()` no longer announces that its rows can be saved from the list. The
  TypeScript server does not have that yet: the list never drew the cells as editable, and the save was always refused.
  Edit the record in its form. `@inlineEditing()` on a list field of a form works as before.
- **Working offline, changes that stayed pending:** the network could come back and nothing was sent until the user went back
  to the tab or opened the app again. It happened with a single tab, when a page was left while it was still loading and the
  network came back in the next seconds, and when the tab that sends was killed. Now they are sent on their own, within about
  15 seconds. Nothing was lost: they stayed on the device. With every backend.
- **Redwood, the row buttons of a list:** they work on an ordinary page, and in a crud with .NET, Python and TypeScript too.
  Removing a row left it there, and editing one opened an empty dialog. In a crud with Java they already worked.
- **Primer, SLDS and UI5, a list whose rows open in a form:** ticking a row that was added and not saved yet ticks that one
  alone. It ticked all the added ones, and removing or moving it took them all.
- **Python, .NET and TypeScript, an app's own buttons on a list** (`@list_toolbar_button`, `[ListToolbarButton]`,
  `@listToolbarButton`): pressing one in the browser runs its method. Nothing was sent. In TypeScript the list also comes back as
  it is now when the method answers nothing or only messages, as in the other backends.
- **UI5, SLDS, Primer and React Native:** what the user types while an answer is on its way stays, on the screen and in the
  next save, unless the server changed that field; and the field keeps the focus. The answer put back the value from before.
  Tried in a browser with UI5, SLDS and Primer; in React Native with unit tests only.
- **Redwood, the ticks of a list:** after a delete, a sort or a search, a row that takes the place of a ticked one is no longer
  ticked, so the next Delete or list button acts only on the rows the user chose. After a delete it happened with .NET, Python
  and TypeScript; after a sort or a search, with Java too. A cancelled or refused delete keeps the ticks.
- **Redwood, lists with Undo** (`Restorable`): every delete shows its own Undo. Only the first one after loading the page did.
- **Working offline with Java:** after Save, Edit or Cancel in a record, the address is the one of the record (`/rooms/2`, not
  `/2`). Loading the page again there showed it empty, with a notice that the changes had not been sent.
- **Working offline with .NET and Python:** Save pressed again in a New form that stayed open after "Saved on this device"
  changes the record it created. It created another one, and both were sent.
- **Python, .NET and TypeScript, a select in a crud's form whose options the server fetches** (`RestOptions` with
  `proxy`): it gets its options. It was empty for every user. With Java it already worked.
- **Desktop app: changes made offline go out only in the name of the person who made them.** With several people on the same
  computer account, they could go out in the name of the next one to sign in. This is what changes:
  - Signing out closes every open screen of the UI in that window. It asks first when there are changes not sent yet.
  - A window left open while somebody else signs in from another one sends nothing more, and says so.
  - Changes that were blocked because the session was over are sent when their owner signs in again.
  - The person is read from the access token or, if it doesn't say, from the id token. **If neither names the person, as with
    a provider that only does OAuth (GitHub), the UI no longer works offline**, and the app says so.
  - **Before you update, let the app send what is pending if your access tokens aren't JWTs with a `sub`, or if sign-in was
    set up after the app had been used without it.** The changes left in that shared copy belong to nobody: they are never
    sent, and the Mateu Sync window only lets you discard them.

  See [Offline on the desktop](https://mateu.io/native/offline-desktop/).
- **.NET: saving a record no longer drops a change to a `Queue<T>`, a `ReadOnlyDictionary<K,V>` or another collection that
  takes its rows in its constructor**, when its rows hold a value the user may not see. The change is saved and the hidden
  value is kept. A collection Mateu can't rebuild is refused with a message, and nothing of the record is saved.
- **.NET: a new row in a list declared as an interface or an abstract class is no longer dropped without a word** when
  the rows already there are of different classes or there are none. Mateu can't tell which class to create, so the save
  is refused with a message and nothing of the record is saved. Declare the list with a class that can be created, or
  keep rows of one class in it. The known issue is removed.
- **Python: in a save, a field cleared in an object the user has just picked from a list, or typed as the object there
  before had it, is saved.** It used to keep the picked object's value, with no message. A save now reads the fields of
  the form as a page's action already did.
- **Redwood, the built-in sign-in:** signing in with an `oidc` provider never finished: with one provider the
  browser went back to it for ever, with several the chooser came up again. A `bff` sign-in that the provider
  refused went round in the same way. The user now lands on the page they asked for, with its filters.
- **Helidon starter: Mateu's log lines were lost.** The starter had no SLF4J provider, so nothing Mateu logs came
  out, the warnings about refused requests included. It now brings `slf4j-jdk14`, which writes to Helidon's own log.
  **If you created a Helidon project from the starter, or followed the Helidon guide, add it yourself:**
  `org.slf4j:slf4j-jdk14`, scope `runtime`; Helidon's parent sets the version. The other Java starters
  already logged, and every Java starter is now tested for it.
- **Micronaut starter: saving from a drawer failed.** Run from its single jar, an app with a CRUD that edits in a
  drawer (`editInDrawer()`) answered "An unexpected error occurred" to every save: the jar's manifest had lost
  `Multi-Release: true`, so the validator did not find its classes for the newer Java versions. **If you created a
  Micronaut project from the starter, add it yourself:** the `maven-jar-plugin` block of the
  [Micronaut guide](https://mateu.io/java-create-your-project/micronaut/). The other Java starters were not
  affected, and all of them are now tested for it.
- **Step-up authentication: when the user does not confirm who they are, nothing that waits for the action runs any
  more.** If you chain actions, this is what changes:
  - The user closes the question, at once or after a wrong answer: the action does not run, and now neither do its
    `OnSuccess` nor its `OnError` triggers. Until now its `OnSuccess` ran.
  - Every attempt is refused: the action does not run and counts as failed. Its `OnError` triggers run, not its
    `OnSuccess` ones. The IntelliJ plugin has no `OnError` triggers: there, nothing follows.
  - A REST action whose source declares `stepUp:` no longer shows its success message or goes to its `successRoute`.
  - A card moved on a kanban board goes back to its column.
  - A streamed action (`sse`) that asks for step-up never runs, because a stream cannot ask the user. It now counts as
    failed: its `OnSuccess` triggers no longer run and its `OnError` ones do, except in Redwood and the IntelliJ plugin,
    which do not run `OnError` triggers after a streamed action.

  The server held the action before and holds it now; a confirmed action works as before.
- **A streamed action (`sse`, a `LongTask`) runs its `OnSuccess` triggers only when it ends well.** If you chain
  something after one, this is what changes:
  - Any error message in the stream, or a task that ends failed: `OnError` runs once, at the end, and `OnSuccess` does
    not. Until now `OnSuccess` ran as well.
  - The user cancels the task: neither runs. Until now `OnSuccess` ran.
  - The connection is cut in the middle of an answer: it counts as a broken connection, so `OnError` runs.

  In the IntelliJ plugin nothing follows in these cases, and Redwood runs no triggers after a streamed action.

  Not changed: the connection drops between two answers while the task is still running on the server. The task is
  resumed as before, but the triggers do not wait for its end: `OnError` runs at the drop if the connection broke, and
  `OnSuccess` if it was closed cleanly. See the
  [known issues](https://mateu.io/reference/known-issues/#what-follows-a-long-task-doesnt-wait-for-its-end-if-the-connection-drops).
- **Going back from a record leaves the list's address in the browser.** With some ways of mounting a list
  (seen on WebFlux, with the list in the app's menu), the arrow beside the record's title showed the list and
  left the record's address: a reload opened the record again. Java.
- **Primer and UI5: the buttons of a dialog's footer are drawn when there is room.** They all went under
  "More": the row shrinks to its content, and it measured itself instead of the footer that holds it.
  UI5's footer buttons are at the end of the bar, as in Fiori, and no longer in its middle; a row of
  buttons without `spacing` keeps a small gap on Primer, SLDS and UI5.
- **Primer, UI5 and SLDS: a listing row with `@DragRows` is dragged from anywhere in it**, as on Vaadin;
  only the text of its naming cell did. Links, buttons, text fields and double-click selection inside the
  row keep working. A drop zone's "Move the selected rows here" button is in the page's language.
- **Primer, UI5 and SLDS: a planning board block dropped straight down on another resource is moved.** Only
  the horizontal distance counted, so keeping the same days was taken for a click. Blocks can also be moved
  and resized without dragging, as on Vaadin: arrow keys, or the buttons under the board.
- **An accordion keeps one panel open, or none, on every web renderer.** On Primer, UI5, SLDS and Redwood
  opening a panel left the other one open; the documentation and Vaadin close it. On the first three a
  `disabled` panel no longer opens, the open panel follows an answer that changes the active one, and a
  rejected save opens the panel with the first invalid field. On Redwood, two accordions without an id on
  one page no longer open and close together.
- **Every icon of `IconKey` draws on every web renderer.** Primer, UI5 and SLDS drew nothing for 421 of the
  641 names (Bed, Car and Coffee among them): 369 now have an icon that says the same and the other 52 a
  generic one. Vaadin and Aura drew nothing for five misspelt names (`Buss`, `Funcion`, `Megafone`,
  `Palete`, `TrendindDown`). On Redwood a name with no glyph left a badge empty and showed as text in a
  matrix cell. A test per renderer goes over the whole list.
  On Primer, UI5 and SLDS an avatar without a name is announced in the page's language.
- **Primer, UI5 and SLDS: the action panel's switch reads "Hide unpopulated"**, as documented; it read "Hide
  empty". On Vaadin and Aura it is now in the page's language.
- **Primer, UI5 and SLDS: a custom component with no registered renderer shows the `<mateu-unsupported>`
  notice**, with the same words as Vaadin; its children are still drawn under it.
- **Primer, UI5 and SLDS: an indeterminate progress bar shows its text**; only a screen reader got it. A
  bar's `theme` (success, warning, error, contrast) colours it, as on Vaadin, and so do a meter's
  thresholds on UI5 and SLDS.
- **A record route under a menu entry opens the record, not the menu entry's list.** A route an author
  registered for a record (`runtime/runs/:id` in routes.yaml or a `RouteEntrySupplier`), under a menu
  entry's route (`runtime/runs`, the runs list), opened the list on Redwood. Redwood's content load names
  the app by type, and the app's menu matched the route by prefix. The authored record route answers
  now. The rule is narrow: only an authored entry with a path parameter and a view model other than the
  app, longer than the app's route. A crud's own sub-routes, embedded levels and the menu entries
  themselves resolve as before. Java and .NET had the bug; Python and TypeScript already resolved the
  route. Every backend has a test.
- **One date locale on a screen: the user's.** A timeline's or a notification's time could read
  "22 dic, 21:50" (formatted on the server in the JVM's locale) beside a listing's "12/21/2026 11:01 PM"
  (formatted in the UI's locale), and a few client widgets (chat, planning board, Gantt, inbox, offline
  outbox) used the browser's default instead of the UI locale. Every client date now goes through the
  UI locale, and an ISO date, date-time or time handed over as text (a `TimelineItem.timestamp`, a
  notification's `when`) is written in it like a date column (`conformance/client/iso-text.json`).
  Vaadin, Aura, Redwood, Primer, SLDS, UI5, React Native and IntelliJ.
- **KPI trends: an arrow and a colour only for a real change.** A `MetricCard` with `trend: up`
  beside a count drew "▲ of 5" in green. The trend label must now read as a change (a signed number
  or a percentage) for its arrow and colour to show; context such as "of 5" is drawn plain. With no
  trend, a signed label gives the direction. A `Stat` no longer treats a missing trend as up (any
  delta used to be a green ▲). Every renderer follows one rule, held to
  `conformance/client/kpi-trend.json`: Vaadin, Aura, Redwood, Primer, SLDS, UI5, React Native and
  IntelliJ (which now also draws MetricCard's arrow).
- **A `@Status` field in a read-only form is a badge, as in its listing.** A read-only form showed the
  raw constant as plain text ("Failed") beside a listing that drew the same value as a red badge.
  The read-only field is now `dataType: status` and carries its `tones`, so every renderer paints the
  badge in the tone `@Status` maps the value to. Before this, the renderers guessed the tone from the
  word, so `QUEUED` had none and `CANCELLED` was red even when mapped to neutral. Editable `@Status`
  fields do not change. Java, .NET, Python and TypeScript backends; Vaadin, Aura, Redwood, Primer,
  SLDS, UI5, React Native and IntelliJ (conformance case `status-field`).
- **A `@Lookup` column in a listing shows the label, not the id.** "t-2" now reads "Billing". Each row
  carries the field's label beside its id, resolved by the field's label supplier as on a form
  (`@Lookup(label = …)`, or the listing when it is a `LookupLabelSupplier`), and the column draws it
  (`GridColumn.labelPath`, experimental). The id stays the row's value for sorting, selection, actions
  and editing. Java, .NET, Python and TypeScript backends; Vaadin, Aura, Redwood, Primer, SLDS, UI5,
  React Native and IntelliJ (conformance cases `lookup-column`, `lookup-column-search`).
- **Redwood: a listing's columns make room for the reader's own text spacing** (WCAG 1.4.12). A user style
  sheet with wider letter or word spacing cut one-word column headers ("Units", "Active", "Total") that
  cannot wrap. The columns are measured with that spacing, and measured again when it changes.
- **Redwood: the URL box of an image field has a name.** It is the field's label (it had none, WCAG 4.1.2).
- **Working offline with a JPA or Spring Data store** (`CrudStoreSyncSource`, a record with their `@Version`): an
  edit sent from the device failed with a locking error although nobody else had changed the record. It is saved now,
  and the device is told the version the store gave it, also for a new record. A real conflict is still reported.
- **A calendar page whose events have no id:** clicking one could open another, and events with the same title on
  the same day were drawn only once. Each one is drawn and opens itself (Java).
- **Lists filtered in memory (the default `CrudStore.find`):** a filter on a number could leave rows out by their
  decimals alone (9.0 did not find 9.00), and very large integers could be filtered and sorted wrongly. Exact match,
  ranges and sorting now compare numbers by value.
- **Building Mateu from source:** two tests failed when the repository was under a folder called `src` or
  `target`.

## [3.3.3] - 2026-12-25

**Roles declared in Mateu now cover more cases.** In 3.3.2 and earlier, a role on the address of a record or on the
class of a list didn't cover every way of reaching the same records and forms: for example, a record could be deleted
from a list open to more people, or opened at an address written in another way. In some of those cases, somebody
without the role could read, change or delete it. The role now counts there too. If your application relied only on
those roles, upgrade, and check the permission in your backend, in each use case. In Mateu you choose what is shown,
and your backend decides, in this version too: see [What Mateu secures and what your application
secures](https://mateu.io/deploy/who-secures-what/).

**Before you upgrade:** this section is for applications with any of these:

- `access:` on the route of a list or of its records
- a role on the class of a list
- a page closed by its route or by a role on its class, with forms or lists inside
- a closed list with a button, its own or a record's, that opens a form without saying which: its method returns
  `Object`, a `Dialog` or a `Drawer` (in Python, also one that doesn't say what it returns; in TypeScript, any form that
  `view()`, `edit()`, `creationForm()` or a button returns)
- an open page that shows a form that a closed list also uses: its buttons may answer 403. Declare the form as the method's
  return type (not in TypeScript), or give it a route with `access:`
- people who work offline, in the browser or in the phone or desktop app
- WebFlux, Quarkus or Helidon: a YAML file with access keys, named after a menu entry
- WebFlux, Quarkus or Helidon: a menu built in code, and a `routes.yaml`, `components.yaml`, `sources.yaml` or `actions.yaml`, or a YAML
  page with access keys
- .NET: roles inside attributes of your own
- Python: classes in modules whose name begins with "collections" or "typing"

Otherwise, there's nothing to do.

**Records whose route asks for a role.** If a route in your routes file asks for a role to open the records of a list
(`recs/:id` with `access:`) and the list itself is open to more people, those without the role can now get a 403,
"You are not allowed to do this", in places where they did not. If they should be able to do it, give them the role, or
take `access:` out of the records' route.

- **In the list:** opening or saving such a record in its drawer, deleting ticked rows when one of them is such a record
  (nothing is deleted then), undoing that delete, and creating a record under the id of such a record. Editing cells in
  the list and your own buttons on the ticked rows work as before: they are the list's, and their roles are declared
  there.
- **What a closed page shows is not closed with it.** Closing a page, by its route or by a role on its class, does not
  close the forms and lists inside it. They can still be opened without the page's role, with what they load, and their
  buttons used: in Java, all those without a rule of their own; in .NET, Python and TypeScript, those the application
  registers. Put the role on the class of the form, or of the list, too.
  Then opening it answers 403: nothing of it is sent, nothing is saved and none of its buttons runs.
  If more people can open another list, a button of that list or of its records can still show them that form: put the role
  on the button too.
- **At another address:** the same where the list is shown at another address, in a menu or inside a page.
- **Editing and creating:** if what asks for the role is the address where a record is edited (`recs/:id/edit`) or the
  one for a new record (`recs/new`), saving it or creating one is refused in the list, wherever the list is shown.
  Opening a record to read it, and deleting it, depend only on `recs/:id`. In Java, .NET and Python, a change made
  offline by somebody without the role is rejected in the same way, also one that was waiting on a device before the
  upgrade: it stays there, with the reason. If they aren't signed in, the app asks them to sign in first.
- **Your own code** that writes to your store has to check the role itself, as before: the `importRows` of an import
  wizard, for example. Put the role on the wizard's class.
- **A route for one record** (`recs/7`) now also counts when your application finds that record under another way of
  writing its id (`07`).
- **Offline (Java, .NET, Python):** devices no longer download such a record, and one that has it removes it the next
  time it synchronizes. A change of it is now rejected when the device sends it: it stays on the device, with the
  reason, and the changes after it wait until the user tries again, edits it or discards it. If the user isn't
  signed in, it isn't rejected: the app asks them to sign in, and then sends it. A dataset with its own
  roles (`@EyesOnly` on its source) isn't affected: those roles decide. In Java, a dataset of your own that no
  list shows or serves needs its own role, even if it reads the same store as a list.
- **A dataset with its own roles, when the session is over (Java, .NET, Python):** the device now keeps its records and
  the changes it hasn't sent, and asks the user to sign in if it has changes to send. Before, it dropped the records
  and marked those changes as not sendable. The desktop app still does.
- **A role on the class of a list** (`@EyesOnly`), or `access:` on the list's own route:
  - **What the list declares goes with it:** the classes of its rows, its detail page, its edit and creation forms and
    its filters, those that answer their lookup fields (in Java, .NET and Python, `@Lookup`), the forms that its own
    buttons and those of its records open, and those of the objects and rows inside them. If what the method of a
    button returns doesn't name the form's class, the form needs a role of its own: put it on its class, and on the
    classes of the objects and rows inside it. That is so for a method that returns `Object`, or a `Dialog` or a
    `Drawer` with the form inside; in Python, also for one that doesn't say what it returns. In TypeScript no method
    says it, so a form that `view()`, `edit()`, `creationForm()` or a button returns needs a role on its own class,
    and so do the classes of the objects and rows inside it. Without it, somebody who doesn't have the list's role may
    be able to open the form, see what it loads and use its buttons. The lists that are only inside its records, or in
    the dialog of one of their fields, also go with it, when the user can open none of those records. If a page that
    more people can open has a button that answers one of those forms or lists, declare it as the return type of the
    method (`public OrderForm open()`, not `Object`), or give it a route of its own. Otherwise, whoever doesn't have
    the role sees what the button answers, but its buttons, its searches and anything it loads afterwards answer "You
    are not allowed to do this". If what closes the records is `access:` on their route, only a list that opens that
    record to them, or a route of the form's own, keeps it working. Filters with a class of their own stay open to
    whoever can open the list. So do the forms that the list's own buttons open. In a crud, the filter bar and its
    lookup fields go on working for them too. If only the address of its records is closed, the objects inside the
    record's form go with it too, unless a page they can open shows them. In TypeScript, only when the list is a crud:
    with a list whose `view()` returns the form, put the role on the classes of those objects.
  - **Opening counts as using.** Opening one of those classes is refused too: nothing of it is
    sent, nothing is saved and none of its buttons runs. A page doesn't count as showing a class to a user if its YAML file keeps that
    field, or the button that opens it, from them. The content of a lazy tab opens for whoever can open the page
    that has the tab.
  - **Offline (Java, .NET, Python):** the devices of whoever can't open any of the lists of a dataset get none of its
    records, and remove those they have the next time they synchronize. A change they send is rejected, a new record
    too: it stays on the device, with the reason, until they try again or discard it. If they aren't signed in, the
    device keeps everything, and asks them to sign in if it has changes to send. If the dataset is for more people
    than the list, say so with a role on its source.
- **A page that shows a form of a closed list.** If a page that more people can open shows a form that a closed list
  also uses, and shows it from a method that returns `Object` or from `component()`, the form still appears for whoever
  doesn't have the list's role, but its buttons, and anything it loads afterwards, answer 403. Before, they worked. If
  a method shows it, declare the form as the method's return type (`public OrderForm open()`), or give the form a route
  of its own. If `component()` shows it, give it a route. Put `access:` on that route for the people who use the page:
  without it, the form is open to everybody. With the route, those people can ask for that form with any record: which
  ones they may have is for your use case to check. In TypeScript this happens with the classes of the list's rows and
  filters and the objects inside them, and the way out is always the route: the return type of a method doesn't count
  there.
- **In the web client, a change made offline is sent only by whoever made it**, also after signing in again. If
  somebody else signs in on the same page while it is being sent, it waits on the device for its owner, and the Sync
  panel doesn't show it to them. The desktop app doesn't have this yet.
- **If people work offline with the Redwood renderer:** in applications where people sign in, changes made offline
  with 3.3.2 or earlier may have been saved without the name of who made them. They stay on the device and can't be
  sent, because it isn't known who made them. A notice says how many there are. Whoever made changes that weren't sent
  has to make them again. If your application gives Mateu the token only after a 401, a page opened or reloaded
  without a network no longer shows the offline data: it's empty, says that you're offline, and its Retry button
  doesn't bring it back. Reload the page once there's a connection: what was saved is still on the device. If it still
  shows as pending, wait half a minute and press "Sync now", in the panel that opens from the sync indicator. In an
  application that can be used with and without signing in, once somebody signs in on a browser, or is only asked to
  sign in, changes that a visitor made offline on it are no longer sent, and visitors can't work offline on it any
  more. Only the number of those changes is shown. This lasts until the site's data is cleared in that browser, which
  also deletes those changes. Before you upgrade, have them sent.
- **If people work offline in the browser:** The safe way is to have nothing pending when you upgrade. Before you
  upgrade, ask people to connect and send their pending changes, each signed in as themselves. Afterwards, somebody
  who still sees a change under "Needs your attention" can press "Try again". If it only offers "Discard", the change
  can't be sent any more: note down what it says, discard it and make the change again. After upgrading the server,
  reload every page that was already open, while connected and before anybody else signs in on it. A page opened or
  reloaded without a network still runs the old version until it's reloaded with one. On the old version, if somebody
  else signs in, a change made offline can still be sent in their name: on computers that several people share, don't
  skip this. A phone app keeps the old version until people install one built with this release.
- **Lists without a route:** in a list shown inside a page, the closed addresses that hang from that page count
  (`guests/:guest/rooms/:id`, where the guest's page shows `rooms`). If users now get a 403 there, give that list a route
  in the routes file. A closed address that nothing ties to the list changes nothing in it.
- **WebFlux, Quarkus and Helidon, a YAML file named after a menu entry** (`shop/orders.yaml`): its access keys now count
  for the class that the entry opens, where the menu says which class that is, as on Spring MVC and Micronaut since
  3.3.2. Otherwise, name the class in the file with `viewModel:`. This doesn't need `access:` on any route.
- **WebFlux, Quarkus and Helidon, a menu built in code:** if your app has a `routes.yaml`, `components.yaml`,
  `sources.yaml` or `actions.yaml`, or a YAML page with access keys, and its menu is built in code, your app will feel
  slower the longer that menu takes to build. Mateu now asks the menus of all your apps on that server and waits for
  them, as it already did on Spring MVC and Micronaut: in every request if together they take less than a quarter of a
  second, and otherwise about every 30 seconds for each person, when opening a page or pressing a button. If a menu reads
  a database or calls a service, keep its result in your own code. A later version will ask them less.
- **.NET, attributes of your own:** a role inside an attribute of your own whose namespace starts with "System" without
  being one of .NET's (`SystemsApp`) now counts.
- **Python, classes in modules whose name begins with "collections" or "typing":** an object of such a class now reaches
  your code as its class, not as a `dict`. If your code reads the `dict`, change it (see below).

See [What the address of a record covers](https://mateu.io/define/yaml/permissions/#what-the-address-of-a-record-covers).

### Fixed

- An address written with extra slashes (`/recs//7`) is now the same as `/recs/7`, also for the roles on its route.
- The role on the address of a record now counts wherever the list opens, saves or deletes that record.
- Deleting ticked rows in a list no longer hangs the browser tab. It happened in Python, .NET and TypeScript with the
  Vaadin renderer, and in Python with Aura too.
- **A button of a record's form is enabled by the record as it is stored**, also on WebFlux, Quarkus and Helidon: a
  page left open could still run one that the stored record no longer allows.
- **Python: classes in modules whose name begins with "collections" or "typing"** (`collections_app`). An object of such
  a class, held by a page or a record, reached your code as a `dict` instead of its class, so what the class declares
  didn't apply to it. It now arrives as its class. If your code reads
  that `dict` (`page.pay["rate"]`), read the attribute instead (`page.pay.rate`).

## [3.3.2] - 2026-12-24

**Before you upgrade:**

- **Python, lists and views inside pages:** if a page gives a list or a view it embeds the value of a field
  the caller may not read, install the new extra: `pip install 'mateu-ui[seals]'` (it brings `cryptography`).
  Without it, that list or view answers 403 for that caller, with a log line that says what to install; the
  page and everything else work as before. Java, .NET and TypeScript need nothing.
- **Rolling upgrades:** such a list or view, drawn by an updated instance, is refused (403) by one still on the old
  version until all are updated. Open pages need no reload.
- **Your own rules now apply in more places, so some users can lose pages, buttons or calls that worked until now.**
  Try the application with a user of each role before you upgrade production:
  - **TypeScript backend, roles:** roles now count in these places too: `access:` on a route that
    names a class, on its nested routes and in its layout, and `@eyesOnly` on an app class. Who does
    not have it gets a 403. Look in the log for `Forbidden [ref`; the line names the route, the class or the action.
    Give the user the role, or correct the rule.
  - **TypeScript backend, `stepUp:`:** a source that declares it (`sources.yaml`, or in code) is not called any more, because
    this backend cannot ask the user to confirm who they are yet. The call gets a 403, with a `Forbidden [ref` line
    that names the source. Serve its pages from another backend, or take `stepUp:` out if the call needs no confirmation.
  - **The four backends, roles on methods and buttons:** `@EyesOnly` on a method that says a value (a banner, a key
    figure, the options of a context selector), on an app's floating button, or on a button of a form inside a
    section now counts: users without the role no longer get it. The page opens as before and nothing is logged,
    so search your code for `@EyesOnly` on those methods and buttons.
  - **The four backends, YAML files that cannot be read:** look in the log of your current version for warnings about
    files in `specs/ui`, and fix them before you upgrade. A page whose YAML cannot be read, or whose layout or partial
    does not exist, is now refused with "This page is not available." The log says `Refused request: a definition cannot be read`,
    with the file and the line. While a file that declares routes, or may be one, gives a syntax error, every page is refused.
    TypeScript did not log these files, so check there that each one is valid YAML. The log does not show every mistake: check
    these files with a YAML validator too, and that your routes open for the roles they should.
  - **Java, views with a YAML layout:** the layout's `eyesOnly`, `readOnlyUnless` and actions' `access:` now count for
    every view, wherever it is drawn. Users without the role no longer get those fields and buttons, and the actions
    answer 403. A view shown in a drawer or inside another page is now drawn with its own layout, as on its page:
    look at those screens before you upgrade.
  - **The four backends, access keys on routes, UIs and actions:** `access:`, `eyesOnly:`, `readOnlyUnless:` and `disabledUnless:`
    now all count on a route, a route file, a `type: UI` file and an action (`actions:`, `actions.yaml`), and any of
    them closes it. If you wrote `readOnlyUnless:` on a route to get a read-only page, users without the role now get a
    403: move the key to the page's layout. To find them before you upgrade, search `specs/ui` for `readOnlyUnless` and
    `disabledUnless` in the files with `routes:`, `type: UI` or `actions:`. After it, the log names each file at startup:
    look for `closes it to whoever does not meet it`.
  - **The four backends, one class with several YAML files:** every YAML file that applies to a class now counts for
    it, not only the file of the route that opens it. At one of the class's own routes, that route's file decides. If
    that route has no file, the routes that name the class decide, with their `access:` and their files (now in .NET
    too). Anywhere else, all the files do. Where two files say different things of one field or action, a user needs
    what both ask for. The log says `Refused request`, or `denied`, with the route or the action.
  - **Java, a file named after a menu entry:** its access keys now count for the class the entry opens, at every route.
    A file with access keys must name its class with `viewModel:`, unless the class has a route of its own. The log
    names each file that needs it, and the line to add: `add this line to the file`.
    To see what a menu's fields hold, the server creates each app class once outside a request, and the classes that
    hold its menu entries. Keep their constructors free of side effects.
  - **The four backends, a class another page shows:** what a class's YAML files hide from a user is now left out also where
    another page of yours shows that class, with the rules of all its files and of the business components they use. If you count on that page showing the
    field to someone its file hides it from, give them what the file asks for. The first time it happens to each
    class, the log says `another page shows it, without`, with the fields and the files.
  - **The four backends, the History of a view (`Auditable`):** entries about a field the user may not see are no longer
    in it. Mateu recognises them by the entry's `field`: the field's name, its label, or a path such as
    `address.street` or `lines[2].price`. If your `history()` writes any other text there (`"P-1 price"`), those entries are still shown to
    everyone who can open the history: write the field's name, or filter them yourself.
  - **The four backends, lists whose rows have a field some users may not see or change:** give the row class an `id`
    those users can see. Without it, a save where the rows can't be told apart is refused with "The rows of … can't be
    told apart. Reload the page and change them one at a time.", for example when a user removes a row and changes
    another in the same save. Without it, too, a row can end up with the hidden value of another one when two people
    edit the same list at once. See [lists whose rows hide something](https://mateu.io/java-user-manual/advanced/security/#lists-whose-rows-hide-something).
  - **Mobile apps (React Native):** build and publish yours again with 3.3.2. In a list whose rows have no `id` the user can
    see, an app built with 3.3.1 or earlier can give an added row the hidden values of the one that was removed. If you wrote
    your own client, give each added row a text of its own as its `_rowNumber`, and don't number the others again.
  - **A record form whose own code replaces a row of a list**, new in TypeScript, and in .NET and Python if the row's class
    has an `id` the user can't see: if some of the row's fields are hidden from the user or locked, their save can store the
    new row with those values of the row it replaced. Show the row's `id`, or set those fields again in the code that saves. See
    [the known issue](https://mateu.io/reference/known-issues/#a-save-can-give-a-replaced-row-the-hidden-values-of-the-row-it-replaced),
    also for the cases that aren't new.
  - **.NET and TypeScript, a list declared as `object` (`Object` in TypeScript):** the browser doesn't get the fields of its
    rows, so a save that removes or moves one of them is now refused. 3.3.1 stored them empty. Declare the list with the
    class of its rows.
  - **The four backends, subclasses:** what a class's YAML files hide or lock now counts for its subclasses too. A
    subclass's own file can only add to it.
  - **The four backends, lists with rows of a subclass:** if a list has a row of a subclass of the class it declares and
    the rows have no visible `id`, a save where they can't be told apart is refused for every user, with the same
    message. Before, that save lost the subclass's own fields. Give the row class an `id`. A list whose rows are all of
    the class it declares, with nothing hidden or locked for the user, is never refused.
  - **The four backends, values worked out in the browser in a row or an inner object:** if a rule of yours fills a
    read-only or hidden field there (a line's total), the save no longer takes it from the request: it keeps what is
    stored, or the class's default in a new row. Work the value out in your `save` too.
  - **The four backends, fields without a class of their own:** Mateu applies the rules of the class that a field declares. In a
    field without its own class (`Object`, `Any`, `object`, `dynamic`, and lists or maps of them), it can't check what a caller
    adds: declare the class, or check it in your application.
  - **.NET, a new entry in a `Dictionary<string, object>` or a `List<object>` whose entries are all of one class:** it is made
    with that class, and data that the class doesn't have is dropped. If the entries are of several classes, or there are none,
    the new one stays as it was sent.
  - **The four backends, another object in the place of one the user can't see whole:** a user who can't see or change some
    field of an object can no longer put another object in its place by sending it to the server, not even with only its id.
    The save is refused, because the server doesn't know what those fields should hold. In Java, to allow it, give the
    field an option supplier (`@Lookup`), from which the server reads it, and that offers it. It doesn't by itself draw a
    list on screen; for that, put the id in the form (`@Lookup String customerId`). When creating, a referenced object's id
    isn't drawn if the database generates it. To point to an existing one, put its id in the form with a list, in the same way.
  - **The four backends, clients that send the object of a field themselves:** some saves that 3.3.1 accepted are now refused.
    - If the object is a record of its own (a `@Lookup`, a relation, a class with a marked or generated id), changing the id in
      its fields (`customer-id`) is refused, even if you send the other fields one by one too. Before, the fields nobody edits
      stayed those of the old one. Send the object whole (`customer`), with its new id.
    - If it is not (a passport), its id is one more field and is saved, unless the object has something the user can't see
      or change. Then only a user who can see and change all of it can change its id.
    - Java: the object of a field sent as `null` is removed, whatever was typed in its fields.
    - Java and Python, the action of a page: an object picked from a list by a user who can't see its id is looked for in that
      list. If two are the same, the action is refused and doesn't run. If none is, Python gives the action the object there was,
      and Java the object as it was sent, without its id and with nothing of the one before.
    - .NET, Python and TypeScript: such an object, sent with another id but without fields that have a value and the user
      can edit, is refused. 3.3.1 ignored it and said it was saved. Send the whole object. A record may still say only its id.
  - **Java, the fields of a related record inside a form** (the customer of an order):
    - If its id is emptied and other fields of it are changed, the save is refused: "… can't be changed without its id. Nothing
      was saved." To take a customer off an order, give the form its id with a list (`@Lookup String customerId`).
    - When creating, if something is typed for a relation that can't create a record, or an id that the field's list doesn't
      offer, the save is refused: "… could not be found. Nothing was saved."
    - A record picked from a list is saved as picked: what is typed in its fields at the same time is ignored. To correct a
      record just picked, save first and then edit it.
    - **Warning, with JPA and the cascade `MERGE`:** editing a customer's name inside one order changes it for every order. The
      change is now saved to the related record. If the relation is only to be shown, mark it `@ReadOnly`.
  - **Java, an application shell with `access:` at its root:** the pages under it now answer 403 to those it doesn't let in, not
    only the shell's own route, and its sources aren't called for them. This is what the documentation says. If a page under it
    is for more people, move it out of that shell.
  - **.NET and TypeScript, a subclass of a page with a route:** if it declares no route of its own, it no longer opens at
    its parent's. The class that declares the route does, whatever the order they are registered in. If you
    counted on the subclass replacing its parent there, give the route to the subclass only.
  - **The four backends, YAML pages in a `.yml` file:** they are not read, and neither are the rules in them. This is not
    new; now the log names each one at startup: look for `is not read`, and rename it to `.yaml`.
  - **Titles from a generated `toString()`:** a record or a Lombok `@Data` class without a `toString()` of your own
    no longer titles its page. Write one, or name a title field. Whatever you write is shown to everyone who can
    open the record.

### Changed

- **The History of a view (`Auditable`) leaves out the entries about a field the user may not see**, in the four
  backends: `@EyesOnly` on the field, or `eyesOnly:` / `access:` in the view's YAML layout. The whole entry goes, before
  the pages, the groups and the totals are made, and no search or filter finds it. A field the user may see but not
  change stays. If your `history()` pages the trail, it is asked for up to 10,000 entries for those users, 500 at a
  time; for the others nothing changes. See
  [Audit / Change History](https://mateu.io/java-user-manual/advanced/audit/#fields-the-reader-may-not-see).
- **The value of a field `@EyesOnly` hides from the caller is left out of more of what the server answers**, in
  the four backends, also when the field is hidden by its page's YAML layout or by an annotation that carries
  `@EyesOnly` through others. A text you write yourself is shown as you wrote it (see the titles below).
- **A text says nothing of what the user may not see**, in the four backends:
  - "Previous answers" of a wizard (`accumulative` layout) leaves out a hidden field.
  - An object with something hidden inside, whose class does not write its own text (`toString()`, `ToString()`,
    `__str__`), shows no text: in a header badge, a key figure, the page's timestamp, a status, the label of a lookup, the
    key of a group and an exported file, where its cell is empty. It counts at any depth: in a list, a map (also as a
    key), a tuple or an optional.
  - A list is not sorted or filtered by it for that user. In Java, a column declared as `Object` or as an interface is
    not sorted or filtered by for anybody, and the log says so.
- **An object you give to a component or to a command leaves out what the user may not see inside it**, in the four
  backends: the rows of a `Grid` you fill by hand, the props of a custom component, the initial value of a field, the
  data of a menu entry, the app state of a micro frontend, and the data of a command or an event that an action returns.
- **If you write your own exporter** (Excel, PDF): the rows it is given are still your whole objects. Write each cell
  with the column's `textOf` / `TextOf` / `text_of` or `valueOf` / `ValueOf` / `value_of`, never the object itself.
- **A page or a wizard with a list whose rows have no visible `id` is not refused** when its rows can't be told apart, as
  saving a record is: the rows left as they were keep what the user is not shown, the others get what the class says, and
  the log asks for an `id`.
- **An action that the YAML file of a class refuses is refused in its subclasses too**, in the four backends, also
  at a subclass's own route. What the file hides or locks was already kept there. Which routes may be opened is not
  inherited: write `access:` on the subclass's route.
- **.NET: a file that names a class with `viewModel:` also counts at the class's own `[UI]` route** when that route
  has no file. It was ignored there.
- **A page may still give a list or a view it embeds a value its caller may not read.** It works with
  it, and the value is kept sealed inside the page (with a key from the uploads secret). Python needs the `seals` extra for this
  (see above).
- **A page's title no longer comes from a generated `toString()`** (a record's, or a Lombok `@Data` class's).
  Write your own `toString()`, or name a title field. The one you write is shown to everyone who can open the
  record, in the four backends (`ToString()`, `__str__`): leave out of it what not all of them may read.
- **What a method says follows its role, in the four backends**: a banner, a key figure or the options of a context
  selector whose method has `@EyesOnly` are left out for users without the role, and so are an app's floating buttons
  and the buttons of a form inside a section that have it.
- **A page whose YAML gives a syntax error is refused, in the four backends**, instead of being drawn without what the file
  says. It holds for its layout or a partial (also when the file is missing), `actions.yaml` or a source file that the page
  uses; the other pages work. While a file that declares routes (`routes.yaml`, `type: Routes`, `type: UI`), or one that
  cannot be told from it, gives a syntax error, every page is refused. The application starts, the log names the file and the line, and so does the page in development mode.
- **Java: `access:` on a route is for the page that opens**, by its class and its own route, also when an app's menu
  opens it. A page that several routes open stays open to whoever may open one of them.
- **Java: a class's YAML layout says who sees and changes its fields also where the class is a record, a row, a
  wizard's step or a field of another view.** A field it hides or locks for the caller keeps its stored value when
  the record is saved.
- **A field locked for the user takes nothing from the query string, in the four backends.** On a page that was just
  made, a parameter of the route still fills it when it has nothing (null, an empty text or a zero). A stored record
  keeps what it has.
- **Access keys count in more places of a YAML file, the same ones in the four backends**: on a route, a route file, a
  `type: UI` file, an action, a partial, a business component's entry in `components.yaml` and a reference to either,
  and beside a page's `layout:`. `eyesOnly:` on a route means the same as `access:`; if both are there, both must hold.
  `readOnlyUnless:` and `disabledUnless:` on a container or a reference lock the fields inside.
- **TypeScript: a page whose file has an access key where it cannot be applied is refused**, and the log names the
  file and the key.
- **TypeScript: `access:` on a route is for everything that route opens**, as in the other backends: the class it
  names (its page, its actions, a crud's records) and the routes nested under it. The rest get a 403.
- **TypeScript: the YAML layout of a route that names a class says who sees, changes or runs what**, as in the other
  backends. The page is still drawn from the class.
- **TypeScript: a YAML layout's `eyesOnly:` and `access:` are read as in the other backends.** A role or a list of
  roles works as a short form. `access:` counts on a component, on one that is not in a list (a card's `content`),
  on a partial or a business component and a reference to it, and on the layout itself, where the page is refused
  (403). `readOnlyUnless:` reaches every field inside. Links, menu groups and buttons follow what the user may open
  or run. `access:` in `actions.yaml` counts for the actions a layout names.
- **TypeScript: a source with `stepUp:` is refused (403)** until this backend can ask the user to confirm who they
  are; Java, .NET and Python ask for it.
- **TypeScript: `@eyesOnly` on an app class is for the whole app**, as in the other backends: the shell and its
  menu are answered to those it names, and a request that names the app is refused (403) for the rest.

### Fixed

- **Saving a record no longer changes what the user may not see or change in the objects inside it**, in the four
  backends: a nested object, a map, the rows of a list or a list in a list, whether the role is in the code or in a
  YAML file. Those values are not sent to that user, and the ones a request brings are not taken. A new row gets
  the defaults of its class (#1667).
- **.NET and Python: saving a row in its own form could empty the list it is in**, with the Vaadin renderer, for every
  user: the other rows of the list were gone, and saving the page then stored it without them. 3.3.1 has it. It is fixed in the server: the browser
  needs nothing. In the four backends, a request to change a list that comes without the list now changes nothing and
  answers an error.
- **.NET: a new row no longer tells the default value of a field the user may not see.**
- **What a user went on typing while the server was answering is no longer put back to what the request carried**, in the
  Vaadin, Aura and Redwood renderers: a slow answer (selecting a row of a list, a button of the page)
  could undo a cell or a field edited in the meantime. A value the server did change still wins. In .NET and Python, selecting a row
  no longer sends the rows back either, so there it is fixed for that case in every renderer.
- **.NET and TypeScript: an object in a step of a wizard is drawn as the form of its fields, with their values.** It came
  out as a text box saying `[object Object]`, or with its fields empty.
- **Python and TypeScript: the row buttons of a list in the form of a crud's record work** (add, edit, remove, move). They answered
  403. They are still refused in a list, or a record, the user may not edit.
- **A value no form lets anybody change is no longer taken from a request inside a row or an inner object either**, in the four
  backends, when a record is saved: a read-only field or class, a hidden field with no condition, one hidden in the
  editor or in the creation form, a generated value, one that is editable only when creating. They keep what is stored; in a new row or object, the
  default of its class. In .NET, Python and TypeScript a hidden field of the record itself now keeps what is stored
  too, as in Java. If your code changes one of those fields in the browser (a rule that works out a read-only total)
  and counts on the save to bring it, work it out in the server.
- **Choosing another object for a field saves that object; `null` removes it.** In the four backends, when a record is
  saved, an object that comes with another `id` is another object: it is saved as it comes, with nothing of the one before. If
  the one before has values the user may not see or change, .NET, Python and TypeScript refuse the save with a message.
  In those three, ids are compared once they are of their field's type (as a text, "01" is not "1"), and a blank id brings back the
  stored one if the object has something the user can't see, also in the action of a page.
  In Python, when the user can't see the ids of the objects a `Lookup()` field offers, the one they pick is looked for among
  those the list offers, by what they see of it, and stored whole with its own id. If none is the same, or two are, nothing is
  saved: "… could not be found. Nothing was saved." If there was no object there, it is saved as it came. The action of a page
  receives the one that was picked, with what was typed in its fields; it doesn't run if two are the same, and if none is, it
  receives the object there was, as before.
  In Java, on a page, an object chosen from a list is the one the list offers, also when what was typed for the one before is
  sent with it, for users who may not see or change all of it. When two of the list are the same, the action is not run and the
  user is told. What is edited of an object that the page loaded is kept, also when the object is one the list offers.
- **Changing only the id of a record inside a form is refused, instead of being ignored**, or saved with the data of the one
  before, in the four backends: "can't be changed by its id alone". The id of an object that is no record of its own (the
  number of a passport) is saved as one more field.
- **Options whose value is an object say only what the user may read of it**, in Python and TypeScript: in a select, a
  lookup's search, a grid's editor or a context selector. They carried the restricted fields too. In Python, a lookup
  whose options are objects of a plain class no longer answers 500.
- **.NET: two users with the same roles are told apart when only `MateuOptions.Identity` says who they are.** A long task and
  an upload ticket belong to the `Name` of that identity when nobody is signed in to ASP.NET. A user who is signed in there
  counts as before. Set `Name` in your `Identity`: without it, those with the same roles still count as one user.
- **.NET and Python: a change made offline is saved as an online one is**, laid over the stored record. A field changed inside an
  object (`address-city`) was lost although the answer said "accepted". In .NET, a changed list or object also lost the values
  the user can't see. The key of a record is never one of its changes. A sync source of your own gets objects and rows without
  what the user may not write; in .NET, if the dataset has a CRUD screen, with what that CRUD has stored there.
- **Java: a field of an inner object is saved when it is edited**, in the form of the record and offline. Offline data is downloaded
  once more by each device after you upgrade, here too.
- **Java: a row added to a list keeps the objects inside it**, in a crud and on an ordinary page. In a crud they were stored as null,
  although Mateu said "saved" (3.3.1, on Vaadin and Redwood).
- **Java: a list is not sorted, grouped or summed by a field that doesn't say what it holds** (one declared `Object`, an interface or
  an abstract class). The request is ignored and the log says so once. Declare the concrete type, or use a field of the row.
- **.NET and Python: the cursor of an offline dataset served from a CRUD** depends only on what its user may read. Each device
  downloads those datasets once more after you upgrade, and again when its user's roles change what they may read.
- **A CSV import only fills in the fields its user may write**, and says how many columns it left out.
- **TypeScript: the rows of a record's lists lost their restricted fields** when a user without the role saved the record,
  even without touching them: they went back to the class's defaults. It happens since 3.0.29 at least.
- **.NET: an object inside a record lost its `[EyesOnly]` properties when its class is a C# `record`**: a user without
  the role stored them as null just by saving. 3.0.29, 3.1.3 and 3.3.1 have it.
- **.NET: a form with a list of lists of objects answered 500.**
- **Java: a list of lists was lost each time its record was saved**, for every user.
- **Saving a record no longer turns the objects of a subclass inside it into the class that is declared**, for every
  user, in the four backends ([#1668](https://github.com/miguelperezcolom/mateu/issues/1668)). The server keeps the class of what it has stored; a request
  can't choose it.
  - **Java:** the record itself and the rows of a list were saved as the class the crud or the list declares, and lost
    the subclass's own fields. The proxies of Hibernate and Spring count as the class they stand for.
  - **.NET:** the record itself lost them when the store returns a subclass of the crud's class.
  - **Python:** the rows of a list lost them, with or without an `id`, and objects in a map or in a list of lists were
    stored as plain dictionaries.
  - **TypeScript:** the rows of a list lost them, with or without an `id`, and so did the objects of a field with no
    declared type.
- **.NET and TypeScript: a subclass that declares no route no longer takes its parent's.** With one in the application,
  even unused, the parent's route could open the subclass, and what the file of that route hides or locks was not
  applied to the parent in other pages.
- **The text search of a crud does not find a row by a value hidden from the user**, also when a YAML file hides it or
  the row is of a subclass.
- **.NET and Python: the `access:` of an action in `actions.yaml` counts also when the action has nothing to run**
  (`steps: []`), as in Java and TypeScript.
- **.NET: a page or a drawer that a long task streams is drawn for the caller who started it**: the fields
  they may read are there, as when an action answers it at once.

### Build

- **Nothing is published to npm until 3.4.** The release no longer runs the npm publish jobs for the Vaadin
  renderer and the TypeScript server, whatever credentials are configured; it still builds, tests and packs both, and
  attests them. They come back in 3.4 as `@mateu-io/vaadin` and `@mateu-io/server`. The `mateu-vaadin` package on
  npm (`0.0.15`, from before 3.0) does not work with 3.x: load the renderer from your Mateu app
  ([Embedded UI](https://mateu.io/java-user-manual/use-cases/embedded-ui/#not-from-npm)).

### Documentation

- **The TypeScript server isn't on npm yet; don't install a package with that name from npm.** The TypeScript
  manual, the READMEs and the starter said `npm install @mateu/server`; that package was never published. Build
  it from the repository instead ([steps](https://mateu.io/typescript-user-manual/#install)). It will be published
  as `@mateu-io/server`. A project from the New Project wizard now takes it from a clone of Mateu next to it
  (`file:../mateu/backend/typescript`) and `npm install` says what to do when that clone is missing; wizards
  installed before the next plugin release still write a registry version: change it to that `file:` path.
- **Only the latest minor is supported, and 3.0 and 3.1 no longer are.** Fixes, security fixes included, go into the
  next patch release of the latest minor; 3.0.29 and 3.1.3 are the last releases of their lines. This shortens what we
  had published (critical and high fixes for the previous minor for 6 months, and for 3.0 and 3.1 until June 2027).
  New page: [Upgrading to 3.3](https://mateu.io/reference/upgrading-to-3-3/), what to set and what changes when you
  move from 3.0 or 3.1. See the [Support policy](https://mateu.io/reference/support-policy/).
- **The sign-in guide is now one tested recipe per framework, and asks for a sign-in by default.** If you copied a
  recipe from it before 23 December 2026, replace it: [the guide](https://mateu.io/deploy/sign-in/) says how to check
  your application in a minute. The rule is about the method, not about the text of the address: everything but a `GET` needs a sign-in. The workshop's lab 6
  and `demo-sign-in` do the same.
- **Where a role goes**: on every class a request can open, not only on the UI class or the menu entry. The examples say
  so in Java, C#, Python and YAML.
- New page: [What Mateu secures and what your application secures](https://mateu.io/deploy/who-secures-what/).

## [3.3.1] - 2026-12-23

**This is a security release. Upgrade.** It fixes three High advisories:
[GHSA-533r-jjpv-pcv2](https://github.com/miguelperezcolom/mateu/security/advisories/GHSA-533r-jjpv-pcv2)
(lists embedded in a page could show, and let users change, the rows of every parent),
[GHSA-gh4x-cmjg-4gfg](https://github.com/miguelperezcolom/mateu/security/advisories/GHSA-gh4x-cmjg-4gfg)
(the parent of an embedded list or view was taken from the request) and
[GHSA-778v-xr3j-68fv](https://github.com/miguelperezcolom/mateu/security/advisories/GHSA-778v-xr3j-68fv)
(server-side REST calls and `enabledWhen` could use values the user is not allowed to set).
3.1.3 and 3.0.29 fix the first and the third.

**Did you copy the sign-in recipe from our documentation before 2026-12-23? Replace it: upgrading does not
change it.** See [GHSA-444m-gp26-4xrp](https://github.com/miguelperezcolom/mateu/security/advisories/GHSA-444m-gp26-4xrp)
and the [sign-in guide](https://mateu.io/deploy/sign-in/).

**Before you upgrade:**

- **Several instances:** set the same `mateu.uploads.secret` / `MATEU_UPLOADS_SECRET` on every one, even
  if you have no upload fields. Without it, lists inside pages can answer 403.
- **Open pages** must be reloaded once. During a rolling upgrade, lists inside pages can answer 403 until
  every instance is updated.
- **A list whose parent is empty now shows no rows**, unless the user can still choose the parent. If yours
  should show rows, declare its parent with `context`.
- **Coming from 3.2.x or earlier: a button on a record (`@ViewToolbarButton`) no longer asks for
  confirmation by default** (since 3.3.0; .NET, Python and TypeScript asked before). Set
  `confirmationRequired` on every one that deletes or cannot be undone.

### Changed

- **An embedded list is bound to the page that drew it.** What a page fixes for a crud or listing it
  embeds (a `@Subresource`'s parent, the values it seeds) is signed when the page is drawn (`_seal`,
  with the uploads secret) and each request of the list is checked against it; a list with no route of
  its own is reached only from its page. A deployment of several instances sets `mateu.uploads.secret`
  / `MATEU_UPLOADS_SECRET` (.NET `UploadsSecret`, Python `uploads_secret`, TypeScript `uploadsSecret`)
  even without upload fields. It holds for every way a page embeds a list: a sub-resource of a page, a
  section or a crud's record, a crud or listing held in a field, an `EmbeddedView`, an editable view,
  and the calls the server makes for the list (a proxied REST source). On a page of its own, a list that
  a page embeds takes those fields from its route only, not from its state or the query string. The page's
  own parent comes from its address: for the fields a list hangs from, the route's path wins over the
  state the browser sends, and a read-only one takes only what the server says, for every kind of page and
  whatever the field a page's code gives the list its parent from. A list about a record not saved yet is
  empty and its store is not asked; a child is saved under the parent of the page it is edited in (Java
  now does as the other backends), or that the route of its list names (`customers/:customerId/orders`). A page
  opened before the upgrade (or by an instance not upgraded yet) has to be loaded again before the lists
  it embeds answer. See [What a request can reach](https://mateu.io/java-user-manual/advanced/security/#what-a-request-can-reach).
- **What the server does for a page uses the page's values.** In a proxied REST source (url, headers,
  body) and in the server's re-check of an action's `enabledWhen`, `${state.x}` is what the page says of
  a field the user cannot edit, or that its address names; the request's state, its parameters and the
  selected rows no longer decide it. On a page defined only in YAML that holds for what the address names:
  use `${route.x}` for the key of a proxied source. See
  [Proxy mode](https://mateu.io/concepts/data-sources/#proxy-mode).
- **A field is the user's only while they can edit it.** For whose lists a page embeds, for the calls the
  server makes for it and for the re-check of `enabledWhen`, the server now asks the question it draws the
  page with: can this user edit this field now? Every other field keeps the server's value, whatever locks
  it: disabled, generated, locked or hidden by role, by the code of the page (`ReadOnlySupplier` and the like),
  by its section, by the access keys of a YAML page (TypeScript only drew those), or drawn as a value. What
  changes for you:
  - A disabled or role-locked field whose value the **browser** fills (a client-side rule, a REST source it
    loads itself) no longer reaches those three from the browser. Compute the value on the server, or leave
    the field editable and check it.
  - A page whose code decides what is locked asks to be reloaded once when it was opened before the upgrade,
    before signing in, more than 8 hours ago, or before the user's roles changed. Text typed on it has to be
    copied first.
  - A call built on a field hidden by role goes out with the server's value; it went out empty.
  - The page's constructor, `onHydrated` and the methods that lock its fields (`ReadOnlySupplier`,
    `VisibilitySupplier`, `DisabledSupplier`, `StereotypeSupplier`) can run more than once in a request. Keep
    them cheap and free of side effects: a counter or an audit entry written there would be written more than
    once. A page with one of those suppliers and slow code in them answers its buttons more slowly.
- **A condition the server cannot evaluate no longer lets an action run** (Python and Java; .NET and TypeScript
  refused it already). `state.name.length > 0` fails while `name` is missing; the server refuses the action and
  logs a warning with the page, the action and the expression. Write it so that it works on a missing value:
  `state.name?.length > 0`. On an empty value the server now says what the screen does (`state.amount > 0`
  with no amount is false). An action whose page cannot be built is refused too.
- **Java: a button on a record page works on the record its address names**, as in the other backends; the
  record named in the state the browser sends counts only where the address names none (a listing, a drawer).
- **A section that is read-only is drawn read-only** in every backend, and so is the result step of a .NET
  wizard.
- **A list whose parent is empty is empty.** When a page gives an embedded list its parent and that
  parent has no value, the list shows no rows and its store is not asked, to read or to write: always for
  a record Mateu draws (one being created, a new row), and on any other page when the user cannot edit the
  parent (a read-only or hidden field nobody filled, a page opened without its path parameter). A list a
  page gives no parent, or whose parent the user can choose and has not yet, works as before. A primitive
  number (`long`, `int`) nobody set is empty; `0` from the path or a stored record is an id. If a list
  shows no rows although your code sets its parent, declare the parent with `context`. See
  [What a request can reach](https://mateu.io/java-user-manual/advanced/security/#what-a-request-can-reach).
- **A record that does not exist says so.** Opening a crud's or a listing's record by an old link or a
  mistyped id answers the not-found page in Python, TypeScript and .NET as it did in Java; it drew an
  empty form.
- **A button on a crud's record is enabled by the stored record.** The server's re-check of `enabledWhen`
  reads the record from the store for a record page's buttons (where nothing can be edited, every field; on
  the record's form, the fields the user cannot edit) and for the rows a bulk action is asked for. When the
  record changed, or was deleted, since the page was opened, the user is told "This is no longer possible.
  Reload the page and try again." and the method does not run. A button with no condition costs no extra
  read. TypeScript and .NET now re-check it for record pages and field actions too (TypeScript also for a
  wizard's completion, .NET also for a proxied action). A listing that cannot find a row by its id keeps
  the rows as sent: its action loads what it acts on.

- **A read-only field that the page sets itself no longer takes its value from the query string.** With a
  default, or a value its code gives it (the signed-in customer), `?customerId=B` does not change it; a
  field the page says nothing about is still filled by a link (`/profile?stayId=7`). Remove the default or
  make the field part of the route if you relied on it. A read-only field inside a section never takes
  its value from the query string (Java did). To know what the page says, a request whose query
  string names such a field may build the page a second time, and run its `onHydrated` and, if the field is
  still empty, a master-detail's `load()` or a tree's `component()` a second time.

### Fixed

- **A release's SHA256SUMS lists its SBOMs again.** When the release run was re-run, the step that
  attaches SHA256SUMS took the file the earlier attempt had written, without the SBOMs (3.3.0 shipped
  like that); each attempt now replaces it.
- **A crud or listing shown through an `EmbeddedView` keeps the parent its page gave it** (Python, .NET,
  TypeScript): in a dialog or a composed page it was drawn without it, so it asked its store with none.
- **.NET: a path parameter fills a property that is not text** (`/orders/:number`, an `int`) on an action
  too: the request failed.
- **The browser's Back after opening a record in a list inside a tab returns to the tab's list.** The
  list moves inside its tab and the address stays the same, so Back used to leave the page. Opening a
  record now writes one history entry (same address) and Back loads the page again with the tab on its
  list; going back with the page's own Back to list takes that entry away, so the next Back leaves the
  page as before. Vaadin, Aura, Redwood, Primer, SLDS and UI5; the conformance journey of lists in a tab
  has a `browser-back` step, walked by the Java, .NET, Python and TypeScript backends.
- **Vaadin and Aura: the browser's Back from a record opened in a tab no longer leaves the page now and
  then.** The tab's list could be drawn a few frames after its answer, so it was missed and opening a
  record wrote no history entry; the list is now looked at again shortly after each answer.
- **Redwood: a click on any cell of a row of a list inside a tab opens it**, as on Vaadin; only its link
  did. The link, the buttons and the selection box keep their own click.
- **Date-times in lists keep everything the value says.** Since 3.3.0 a date-time cell (also the
  first column, and lists inside a record) is written in the UI's locale; it dropped the seconds and
  the zone. Now the seconds are shown when the value has any (`03:56:12`, and a fraction as it came),
  and a zoned value says its zone (`UTC`, `+02:00`, `Europe/Madrid`); a value on the minute still
  reads `03:56`. The same in every renderer.
- **.NET: YamlDotNet 18.1.2**, which fixes a stack exhaustion on deeply nested YAML (GHSA-r5w3-c3gf-w53h).
- **`@Toolbar` buttons without `order` keep their declaration order.** Java listed a class's methods
  in the order the JVM gave, which could change from one start to the next; it now reads the order
  from the class file (a method that overrides another keeps its place). .NET sorts by declaration
  too; Python and TypeScript already kept it.
- **Primer, SLDS and UI5: the address of a list in a `@UI` with a path of its own** no longer repeats the
  path (`/sideways/sideways/s12`), and opening such an address (a reload, a copied link) shows the record
  instead of the list.

### Security

- **Dependencies with known critical and high vulnerabilities, updated within their lines.** The
  Spring Boot BOM moves to 4.2.1 (Tomcat 11.0.30, Jackson 2.21.9; it fixes CVE-2026-118028 in Tomcat
  and CVE-2026-89407, CVE-2026-89425, CVE-2026-68497, CVE-2026-91776 and CVE-2026-91777 in Jackson),
  and the Helidon MP adapter is built against Helidon 4.5.8 (Jackson 2.21.9). An application that
  manages these versions itself should move to the same releases. A scan of the Maven SBOM finds no critical or high vulnerability left.

## [3.3.0] - 2026-12-22

### Added

- **A guide to designing a screen**, in three layers: information architecture (with the ORCA process
  of Object-Oriented UX and what each result becomes in Mateu), UX and graphic design, with a booking
  record page worked out from the first question to the code:
  [Designing a screen](https://mateu.io/ux-patterns/designing-a-screen/). The
  [UX rules](https://mateu.io/ux-patterns/ux-rules/) gain two groups, `IA-01` to `IA-14` and `GD-01` to
  `GD-14`, and the `mateu-ux-review` skill gives a verdict for each layer, starting with the
  information architecture.
- **A plain `Listing` can be a `@Subresource`.** A read-only list inside a record no longer has to be a
  crud with everything switched off. A `@Subresource` whose type is no list at all used to draw an
  empty box; now the page fails with a message that names the field and says what to declare. (Java)
- **`@Button(busyLabel = …)` and `@Toolbar(busyLabel = …)`.** They say what the button shows while its
  action runs and leave its check of the form as it was. Doing it with `@Action(busyLabel = …)` turned
  the check off, because an `@Action` on a button replaces what the button does by default and its
  `validationRequired` is `false` unless written; that still holds, and the docs now say so. (Java; in
  .NET, Python and TypeScript the busy label never affected the check.)
- **A tone on key figures and tabs.** A page that implements `ToneSupplier` says which `@KPI` figures
  are drawn in colour (an amount overdue in red) and which tabs carry a ⚠, also from its data (.NET
  `IToneSupplier`, Python `ToneSupplier`, TypeScript `toneOf`; fluent `KPI.tone` and `Tab.tone`; wire
  `KPIDto.tone`, `TabDto.tone`). Redwood draws the warning on the tab and not the colour of the figure.
- **`MetricCard.lowerIsBetter`** (experimental; .NET `LowerIsBetter`, Python `lower_is_better`): for a
  metric that is good when it falls, such as overdue invoices, the trend keeps its arrow and swaps its
  colour. In every backend and renderer.
- **`MetricCard.lowerIsBetter` and `Stat.lowerIsBetter`** (experimental; .NET `LowerIsBetter`, Python `lower_is_better`): for a
  metric that is good when it falls, such as overdue invoices, the trend keeps its arrow and swaps its
  colour. In every backend and renderer.
- **`@MainFilter(foldsToChip = true)`** (experimental, opt-in; .NET `FoldsToChip`, Python
  `folds_to_chip`, TypeScript `foldsToChip`): a quick filter is a field until a search applies it, then a
  removable chip, so the results start higher. Redwood; the other renderers keep the field.
- **`selection` on the actions of a `CollectionDetail`** means the open item:
  `@Toolbar(selection = ActionSelection.ONE)` keeps *Approve* disabled ("Select an item") until one is
  open, and the server refuses the call. Every backend. It used to compare with a row selection these
  pages do not have, so such a button could never be enabled.

### Changed

- **A month of days fits in the matrix grid.** On Vaadin and Vaadin Aura a `MatrixGrid` with 13 columns
  or more spans the page and its columns are as narrow as their figures (31 days at 1440 px; 12 before),
  its headings stack the weekday over the day, the compact density applies (rows of about 24 px), and the
  grid takes the height left in the window instead of stopping at 36rem. `danger` is now a solid fill
  with white text, at 3:1 or more against an open cell in light and in dark; `info`, `success` and
  `warning` are easier to tell apart in dark. Nothing to declare. Docs:
  [matrix grid](https://mateu.io/ux-patterns/matrix-grid/#sizes-density-and-colours).
- **A list field of a record reads like a listing.** The columns of a `List<Row>` field keep their real
  type on the wire (`integer`, `number`, `date`, `dateTime`, `time`; until now everything but a boolean
  was `string`), so dates are written in the UI's locale and numbers line up at the end. `@IconFor`,
  `@ToneWhen` and `@Aggregate` work on them too: the browser totals the rows the record holds. Java,
  .NET, Python and TypeScript; Vaadin, Aura, Primer, UI5, SLDS and React Native. The renderers of
  Redwood and IntelliJ are unchanged. Docs:
  [the same rules in a record's rows](https://mateu.io/ux-patterns/listing-cells/#the-same-rules-in-a-records-rows).
- **Redwood pages keep their margins beside a side menu.** In an app with a docked menu
  (`HAMBURGER_MENU`, `RAIL`) every page went edge to edge and a declared `@PageWidth` was ignored.
  Pages now keep the width they declare (or their type's), centred in the room the menu leaves, with
  24px on each side. To keep the old look, ask for it: `@App(pageWidth = PageWidthStyle.EDGE_TO_EDGE)`
  for the whole app or `@PageWidth(PageWidthStyle.EDGE_TO_EDGE)` on a page (forms get full width).
- **Redwood full-width pages have the margins of Redwood's page guide:** 24px outside (96px from a
  1584px window) and 48px inside, so their content starts on the title's line; it touched the edges
  before. On a phone no page has outer margins and its content is 16px from the edge.
- **Redwood row actions are one menu.** A row with two or more actions shows a single "⋮" with all of
  them, instead of a line of outlined buttons that made rows taller and cut the data off; one action
  alone stays a (borderless) button. An action that must be in sight on every row can have a button
  column of its own. Cards follow the same rule.
- **Redwood cards and phone list items: a row's checkbox, menu and buttons are no longer inside the
  card.** The card is itself a button, so a screen reader could not reach them, and the checkbox had
  no name; it now has the row's title.
- **Redwood listing columns follow their content.** Numbers, dates, badges and buttons are never cut;
  the column that names the row gets its room first; the other texts end in an ellipsis and say their
  whole value on hover or focus. A table that still does not fit scrolls sideways by whole columns,
  never half a value under the pinned row menu, which takes only its button's width. Declared widths
  (`@ColumnWidth`) are kept.
- **Redwood listings on a phone are list items:** title and status first, then the other values and the
  row's menu, in place of a sideways-scrolling table whose pinned buttons hid the data. A listing that
  needs its columns (inline editing, groups, totals, a tree) keeps the table; `gridLayout = table` keeps
  it on any listing.
- **The Redwood header says the working context.** `@AppContext` shows its current values
  ("Project: Production") on the button that opens the picker; it was a gear without them.
- **Redwood type and spacing.** Page titles and subtitles in the sans headers are regular instead of
  bold (welcome and guided process keep their serif), and sections are 24px closer together.
- **Redwood's search button moved to the header.** "Search or go" (`@App(askLabel, askIcon)`) was a
  round button floating over every page, on top of the last row or the page's actions. It is now an
  icon button in the header; the shortcut is the same. An app without a header keeps the floating
  button, with room reserved under the content. On a phone the header's values (`@AppContext` and the
  like) show their value without the label, which screen readers still hear.

### Fixed

- **Redwood: the Delete of a list inside a tab waits for a marked row**, as on Vaadin; it was enabled
  with nothing marked and did nothing.
- **Timeline:** on SLDS the line no longer runs through the event titles, and on UI5 an event with an
  action says its title once.
- **The top bar fits a phone** (Vaadin and Aura). With the menu as tabs, its last icon hung 18 px off the screen at 390 px
  and the page scrolled sideways.
- **Vaadin: a form no longer opens scrolled down to a list box that has a value.** `vaadin-list-box`
  brings its selected item into view with `scrollIntoView`, which also scrolls the page: a form whose
  `@Stereotype(listBox)` field started with a value opened scrolled down to it. The selected item is
  now brought into view inside the list box only (single and multiple selection); moving the focus with
  the keyboard still scrolls the item into view as before.
- **A long line in a code block scrolls sideways instead of being cut.** Markdown code blocks
  (`<mateu-markdown>`, e.g. the Explorer's Code tab) ran past the edge of what held them, cutting long
  lines with no way to read the rest; they now scroll horizontally, by mouse or, once focused, with the
  arrow keys.
- **Markdown code blocks and tables use the whole width of what holds them** (every web renderer but
  Redwood, which already did). The 72 characters a line of text stops at also stopped them, so a table
  or a code block scrolled inside a card with room to spare. Only the text keeps that reading width (a line
  that is only code, such as a file's path, does not); a
  component that declares its own `max-width` still sets it for everything. They scroll only when they
  do not fit. On Vaadin, Aura and Redwood a long path or address in the text breaks into the next line
  instead of being cut at the edge of a phone.
- **Vaadin and Aura: a `ProgressBar` in a `VerticalLayout` was as wide as its text** (about 125 px); it
  now takes the width of the stack. A `style` declared on it was applied twice, so `width: 50%` drew a
  quarter.
- **Vaadin and Aura: a `FileList` drew the plain file icon for every MIME type** (`application/pdf`,
  `image/png`, the office ones); only short words such as `pdf` had an icon of their own. On Primer,
  SLDS and UI5 the word `image` had none.
- **UI5: the percentage beside a progress bar is a whole number** (1 of 3 read `33.33333333333333%`).
- **Vaadin and Aura: an `OfferCard` cut its title and subtitle after one line**; they now wrap.
- **A top menu entry that opens a submenu says so.** With the menu on top, Vaadin (Lumo) drew an entry
  with sub-options like a plain one; it now carries Vaadin's chevron after the label, and on Lumo and
  Aura the chevron turns while the submenu is open. A group that opens as cards
  (`@Menu(display = cards)`) had the same problem in Primer, UI5 and SLDS and now carries each design
  system's own arrow (on Vaadin its arrow was barely a dot, and is now a chevron); on UI5 it is also announced as opening a dialog. Entries that go straight to a
  page are unchanged. New UX rule
  [NAV-09](https://mateu.io/ux-patterns/ux-rules/#navigation-and-shell).
- **A number declared money is written as money while it can be edited (Vaadin, Aura).** A
  `@Stereotype(money)` on a `BigDecimal`, a `double`… was a plain number input ("12450.5"); it now shows
  the amount formatted in the UI's locale ("12,450.50") and the plain number while it has the focus, as
  the other renderers did. An `Amount` follows the same rule, in its own locale. The field accepts either
  decimal mark, typed or pasted, and is now a text input with a decimal keyboard: a test or a stylesheet
  that looked for `vaadin-number-field` inside `mateu-money-field` finds `vaadin-text-field`.
- **The tree select has a name, and its tree no stray "Label" header (Vaadin, Aura).** Screen readers
  hear the field's label and its value, and that it opens a tree; its arrow, barely a dot, is now a
  chevron. On UI5 the button of a tree select or a lookup was not named by its label either.
- **A nested form's card keeps its padding inside a section (Vaadin, Aura).** Its fields touched the
  card's border.
- **Selecting a range in a matrix grid no longer selects its text**, and the Selection bar stays in view
  at the bottom of the window (Vaadin and Vaadin Aura; the bar also in Primer, UI5 and SLDS). Opening a
  cell's editor no longer widens its column.
- **Bulk actions of a list embedded in a record run.** With a crud as `@Subresource`, pressing a
  `@ListToolbarButton` over the selected rows did nothing or was refused. (Java)
- **A record opened from a list keeps its header.** Opened from a `Navigable` listing it lost its header
  badges, and its toolbar ignored `order` and `group`; it is now the header the record has on its own
  route. (Java)
- **A list embedded in a record behaves as a piece of that page** (Vaadin and Aura). It asks for the page size it
  declares (it always asked for 10 rows), it no longer repeats the record's breadcrumb nor its
  previous/next buttons, it is as tall as its rows instead of filling the window, it shows a pager
  only when there is more than one page, and it draws no search bar when there is nothing to search.
- **A crud of `NoFilters` offers no filters.** `FilteredAutoCrud<NoFilters, Row>` offered every field
  of its rows as a filter; it still filters by what its page fixes (a record's id). Java only: the
  other backends have no such type.
- **The columns of a board share its width** (Vaadin, Aura, Primer, SLDS, UI5): each was 16 to 17 rem
  whatever the page, so six did not fit a 1440 px window. They are now between 12 and 20 rem.
- A matrix grid draws the `unlock` icon, and takes `vaadin:` names for the icons it knows, instead of
  printing the word.
- With a one-entry tab menu the app's name no longer sticks to the top edge of the window (Vaadin, Aura).
- **A record's actions are on the page on a phone** (Vaadin and Aura). At 390 px the key figures and
  the buttons ran off the right edge together; they now wrap, and the buttons that fit stay buttons.
- **A date typed and confirmed quickly no longer hides the page from screen readers** (Vaadin and
  Aura). Confirming a date with Enter before the calendar had opened left everything else, a dialog's own
  buttons included, with `aria-hidden`.
- **Markdown tables look like tables on Vaadin** (Lumo and Aura): an outline, a header row that reads as
  one and lines up with its cells, a line between rows and room in the cells, in light and dark. A table
  wider than its place scrolls sideways inside its own box, by keyboard too, instead of running past it.
  Before, the browser's bare table was shown: header centred over left-aligned cells, no lines. Primer, SLDS
  and UI5 already had this.
- **A popover opened with a click keeps its inner padding** (Vaadin and Aura). Its text, or a list's
  bullets, touched the edge of the panel; one opened with the pointer already had the padding.
- **`CookieConsent` remembers the answer in the cookie it declares** (Vaadin and Aura). `cookieName` was
  ignored, so every notice shared one cookie: closing one closed them all, and changing the name did not
  show it again. A notice that declares no texts gets its default ones; it was an empty bar.
- **Lists show their bullets on SLDS.** The design system's own reset removed the markers, so a
  `BulletedList`, a `@BulletedList` field and the lists of a Markdown text read as loose lines (a
  numbered one without its numbers).
- **Redwood: a Markdown table wider than its place scrolls inside its own box.** Its card cut the last
  columns off, with no way to reach them on a phone.
- **The component descriptions are whole again.** The catalogue (`uidl-catalog.json`, the schemas, the
  docs' component list and the Explorer) dropped the markup a description quotes ("a horizontal divider
  line ()", "a simple of text items") and quoted an internal plan. Code in them is now code, and the plan
  is gone from the public Javadoc.
- `BulletedList` and `HeroSection` have a page of their own in the
  [component reference](https://mateu.io/java-ui-definition/components/).
- The docs of `Container` and `FullWidth` say what they do: a container is not the page's container, and
  `FullWidth` fills its place, not the browser window.
- **Redwood: what was typed in a form disappeared from the screen after visiting another tab**, folding a
  panel or reordering tiles, although it was still sent on save. The fields now keep showing it.
- **Redwood, `PlanningBoard`:** the line of today is drawn behind the blocks, not across their names.
- **Redwood, grids edited in their rows:** the row number is on the line of its fields.
- **Redwood, compact tables** were some pixels wider than their box and scrolled sideways.
- **Header badges on a record opened from a listing or crud (Java):** `@BadgeInHeader` fields and
  `HeaderBadgesSupplier` were ignored there, so the badge was missing and its field shown nowhere. The
  record's page now follows the same rule as any other page.
- **A `CollectionDetail`, `CalendarPage`, `TodoList` or `GeneralOverview` opened from an app's
  `@Menu` came without its data.** The page was never bound to the request, so a collection said
  "5 items" over an empty list. All renderers (Java backend).
- **Redwood, `CollectionDetail`:** its toolbar actions are drawn in the header; each row is a list item
  (title, caption under it, badge beside it) instead of columns the narrow pane cut off; and a search
  with no hits no longer raises a script error.
- **Redwood, `ItemOverview`:** its actions are drawn: the primary one, up to three more, and the rest
  under *More* (none was visible unless it had an icon). The title, subtitle and first badge are no
  longer said twice, and the facts line up in two columns.
- **Redwood, numbers in a grid edited in its rows:** aligned at the end with two decimals at least
  (24.90), and the read-only values on the editors' line.
- **Redwood, weekends:** in a `MatrixGrid` unmarked cells were grey and a neutral-toned weekend lighter
  than they were; now only the marked ones are shaded. A `PlanningBoard` of up to two months shades its
  Saturdays and Sundays.
- **Redwood:** a record opened from a full-width listing starts on its header's left edge (it was 24px
  off); an empty state below other content no longer sticks out of the page's card; and the header of
  an overview or collection page is no longer framed by a second card.
- **Header badges on a record opened from a listing or crud (Java):** `@BadgeInHeader` fields and
  `HeaderBadgesSupplier` were ignored there, so the badge was missing and its field shown nowhere. The
  record's page now follows the same rule as any other page.
- **Back and Forward (Redwood).** Back from a record opened by its row changed the URL and left the
  record on screen; the same happened between a record's tabs, and with the pages and searches of a
  listing that is the app's first page. Picking an item in a `CollectionDetail` or `GeneralOverview` never
  reached the URL, so Back left the page. A listing gets its scroll back every time, not only the first.
- **Back to the first page of a listing (Vaadin, Aura):** page 2, a record, Back, Back stayed on
  page 2 and lost the first page from the history.
- **The scroll of a listing on Back** is kept every time, in every web renderer; after a Forward it
  was lost.
- **Redwood quick filters (`@MainFilter`) were not drawn at all:** their fields raised a script error.
- **Redwood, a `PlanningBoard` on a phone:** row labels are no longer cut.
- **Redwood forms:** the gap before the section that follows a form was twice the usual one, and the
  text of an aside column touched the field beside it.
- **Banners follow the dark theme.** Page and form banners, and the offline notice, were pale panels on
  a dark page. Vaadin and Aura; the colours can be set with `--mateu-banner-*`.
- **A date or an amount in the first column of a crud is formatted**, as in the other columns. The column
  that opens the record showed the raw value (`2027-05-03`).
- **A question about cancelling no longer offers "Cancel" twice.** Next to *Cancel booking* the other
  button now says "Go back", in the app's language. A declared `confirmationDenialText` wins. Every
  renderer.
- **A list button keeps its busy label.** `@Toolbar(busyLabel = …)` and `@Action(busyLabel = …)` had no
  effect on a `@ListToolbarButton` (Vaadin, Aura) or on a `@ViewToolbarButton`. In .NET, Python and
  TypeScript the action options of a record's own buttons were ignored altogether, confirmation texts
  included.
- **A list in a tab opens its records inside the tab.** On a page bound by the routes registry or a YAML
  route (`bookings/:id`), *New* and opening a row drew the whole page again inside its own tab, and
  changed the browser's address. In .NET, Python and TypeScript they left the page. The form now opens
  in the tab, *Cancel* and *Back* return to the list, and the crud keeps what its page fixes
  (`@Subresource(context = …)`) when it saves. The four servers walk the same steps in
  `conformance/lists-in-tabs`.
- **Python, .NET, TypeScript: a list inside a tab keeps the record it belongs to** when searching,
  creating, opening and going back.
- **A list in a tab is drawn with the TypeScript server.** On Vaadin and Aura the tab read "Cannot display
  mateu-app".
- **Cancelling the edit of a record goes back to the record** in a .NET listing with `INavigable` and
  `IEditable`. It went to the list.
- **On Redwood, a list in a tab has its buttons.** *New*, *Delete* and the crud's own
  `@ListToolbarButton`s were not drawn there, and a row could not be opened. They act on that list, with
  the rows marked in it.
- **The column chooser is drawn whole** (Vaadin and Aura). Beside a tall search bar it was wider than its
  place and its right side was cut off.
- **A date-time field stays in its column.** On Vaadin and Aura it ran over the field beside it.
- **A new grid row asks for its id.** The id was hidden, as in the form of a new record, although no store
  assigns it, so a row whose id is required could not be added. One marked `@GeneratedValue` is still not
  asked for. (Java)
- **A page with an `Instant`, `OffsetDateTime` or `ZonedDateTime` field opens** instead of failing with
  "Something went wrong". (Java)

### Changed — a default that changes

- **A record's header stays in view** (Vaadin and Aura). When a page with key figures (`@KPI`) scrolls, its header is
  pinned as one line: title, key figures and actions. Nothing below it moves when it changes. Pages
  without key figures, pages with a section index (their header was pinned already) and windows below
  600 px are as before.
- **An `Amount` without a locale follows the language of the interface.** It was always written the German
  way (`1.552,00 €`). To keep that, write `new Amount("EUR", 1552, "de-DE")`. `Amount.locale()` is now
  `null` when none was given, and `toString()` then uses the JVM's locale.
- **`@KPI` writes dates, times and amounts by their type**, in the language of the interface; they were
  shown as the text of the value (`2027-05-03`). A figure you format yourself as a `String` is unchanged.
  Wire: `KPIDto.dataType` and `KPIDto.locale`.
- **`@ViewToolbarButton` does not ask for confirmation unless you say so.** Its `confirmationRequired` is
  now `false` by default, like that of `@ListToolbarButton`. Java apps see no change on a plain button:
  the documented question never reached the browser. In .NET, Python and TypeScript a plain button did
  ask, and now runs at once. Set `confirmationRequired = true` on what destroys something or cannot be
  undone. A confirmation text on the method also makes it ask, and in Java both now work.
- **`@ListToolbarButton` asks when its question is written.** A confirmation text on the method was ignored
  unless `confirmationRequired` was set too. The rule is now the same on a list and on a record: a button
  asks if the flag is set or a confirmation text is declared.

## [3.2.0] - 2026-12-21

### Added

- **The busy button.** While an action runs, the button you pressed shows a spinner inside it and
  keeps its width; `@Action(busyLabel = "Saving…")` makes it say what it is doing (.NET
  `[ActionOptions(BusyLabel = …)]`, Python `@action_options(busy_label=…)`, TypeScript
  `@actionOptions({ busyLabel })`, YAML `busyLabel:` on an action, fluent `Action.busyLabel`; wire
  `ActionDto.busyLabel`, translated like any label). Without one the button keeps its own label beside
  the spinner. A run whose button shows the wait no longer raises the page-wide veil, so the rest of the
  screen stays usable — the second press of the same action is still refused. The busy label is
  announced once through the polite live region; the end is not announced. Each renderer draws its
  design system's own busy indicator (Vaadin/Aura, Redwood, Primer, UI5, SLDS, React Native, IntelliJ;
  UI5 shows its button's own loading state and only announces the busy label), still with
  `prefers-reduced-motion`; what they all do is pinned by
  `conformance/client/busy-button.json`. Docs:
  [the busy button](https://mateu.io/ux-patterns/slow-connections/#the-busy-button); Explorer:
  *Busy button: spinner and busy label*.

## [3.1.2] - 2026-12-21

### Changed — a default that changes

- **A list of few plain columns inside a form is edited in its rows.** An editable `List<Row>` field
  whose app declares nothing about how its rows are edited used to open a detail form beside the grid
  (an "Edit" button per row). Now, when the row has 1 to 5 fields to fill in and each is text, a
  number, a boolean, a date or a choice (no multi-line text, upload, lookup, date-time, nested list or
  object, nor a field hidden in the list or the editor), the cells are its editors: "+" adds a row and
  puts the focus in its first cell, Enter goes down the column, Escape puts back what the cell held, a
  broken cell shows its message in the cell and the save is refused, and a row added and left empty is
  dropped on save. Where the cells do not fit (a phone) every row is a small stacked form. Rows with
  more fields keep the form. **To keep the form**, declare it: `@DetailFormCustomisation` (or
  `@MasterDetail`, `@OnRowSelected`); `[DetailForm]`, `DetailForm()` and `@detailForm()` in .NET, Python
  and TypeScript. The rule is decided in one place per backend and documented in
  [Grids](https://mateu.io/java-ui-definition/grids/#editing-the-rows-of-a-list-in-the-row-or-in-a-form).
  Vaadin, Redwood, Primer, UI5, SLDS and IntelliJ edit in the row; React Native keeps its row form.
- A list with `@InlineEditing` now also checks its cells' constraints on save (`@NotEmpty`, `@Min`…,
  in the cell and on the server) and drops a row added and left empty.
- The TypeScript server answers "+", remove, move up/down of a list edited in its rows (it answered none).
- .NET: a list edited in its rows keeps the other rows when one cell is cleared or holds text in a
  number column (the whole list used to be dropped silently); a new row's enum is its name, and a
  `[Hidden]` field is no column.

### Fixed — what a UX review of the generated screens found

- **The side menu on a phone** starts closed, opens over the page and closes on a navigation in
  every side-menu shell: `HAMBURGER_MENU` (what `AUTO` picks for a menu of more than 7 entries) and
  `RAIL` now do what `MENU_ON_LEFT` already did. On Redwood the navigator no longer covers the page
  when a phone opens the app. Wide screens are unchanged.
- **The "There are validation errors" toast** (web renderers on `libs/mateu`) goes when the next
  action succeeds, the corrected form is sent, the form closes or the user moves to another screen; a
  second refusal replaces it. It used to stay above "Item saved successfully". Every other error still
  stays until it is dismissed, and the toast is announced as before.
- **A search or filter with no hits** says "Nothing matches your search or filters." and offers
  "Clear search and filters" (every web renderer and React Native, six languages). It used to say "Nothing here yet."
  ("No data" in Redwood and the React renderers), which is still what a listing with nothing in it and
  no condition set says. A listing's own `emptyStateMessage` wins in both cases.
- **Dashboards** (Vaadin and the neutral web renderer): a long KPI value steps down in size and widens
  its tile instead of running over the next one. A dashboard that declares no `columns()` nor spans no
  longer squeezes every panel into one row: a leading chart takes a full row and the other panels share
  rows of up to three, as Redwood draws it. Declared columns, spans and `reorderable()` are unchanged.
- **An editable grid inside a form** (Vaadin): the row editor goes below the grid where the two do not
  fit side by side (the grid's own width under 40rem: a phone, a drawer); the row's "Edit" column is as
  wide as its text; the buttons under the grid say "Add row" and "Remove row" instead of a bare + and −
  with no accessible name. Redwood: the row's edit and remove icons stay on screen when the table
  scrolls sideways.
- **A wizard's progress bar** says which step of how many: "Step 1 of 3 · Guest" (Java, .NET, Python
  and TypeScript; every renderer). The step being filled in counts, so the first one no longer shows an
  empty bar. On the wire only the bar's `text` and `value` change. `@WizardProgress` STEPS and RAIL are
  unchanged.
- **Confirmations** that declare no texts say what will happen and to what, instead of "One moment,
  please / Are you sure? / Yes / No" and "Delete the selected items?": the title and the confirm button
  carry the action's own verb, the message names the record ("“BK-7 · Ann Lee” will be deleted. This
  cannot be undone.") or says how many, and the other button says Cancel. The confirm button of a
  delete, or of an action with `color = ERROR`, looks destructive (Redwood too). An action-tree item's
  `confirm` question gets the same title and buttons. Declared texts win as before, each on its own.
  Every renderer, six languages; nothing changes on the wire. A test that clicks "Yes" has to click the
  action's name now.
- **A wizard's buttons** keep 1rem from the last field instead of sitting against it (four backends:
  the bar's `style` on the wire; the React renderers and React Native now honour `margin-top`).
- **An editable grid field** says "Edit" through the app's translator in every backend (Java also in the
  user's language from its own catalogue), and "No lines added yet." in six languages.

## [3.1.1] - 2026-12-20

A security and correctness release for every backend and renderer: upgrading is recommended. The
npm package `@mateu/server` (the TypeScript server, a preview) is not published; its entries
concern whoever runs it from source.

### Changed — behaviour to check when upgrading

Each of these can change what an existing application does.

1. **Exports (Java).** A listing that does not offer an export (`csvExportable()` and its
   siblings false) now answers 403 to that export; it used to run. An export has the listing's
   columns: inherited fields in, static members out.
2. **Page size (Java).** A search that sends no `size` gets the listing's declared default, else
   20. It used to reach a plain `Listing` as "every row".
3. **Sorting (Java).** `CrudStore`'s default `find` sorts by a field or a bean property of the row.
   A sort field naming a bare method is ignored. On every backend a sort by a path into a field
   the caller may not read (`badge.code`) is dropped.
4. **Bulk actions (every backend).** On a crud (`AutoCrud` / `FilteredAutoCrud`, .NET `Crud<T>`,
   Python `Crud`, TypeScript `Crud`) the selected rows a `@ListToolbarButton` method receives are
   read again from the store by id (one lookup per row): the method gets the stored rows as the
   caller may read them, not the posted ones. A row the store does not have is left out, a row
   selected twice counts once, more than 10 000 selected rows are refused, and if the lookup
   fails the action does not run. `enabledWhen` over `selection` is checked against the stored
   rows; TypeScript did not check it on the server for a bulk button and now does. Not changed: a
   hand-written listing, and a store that cannot find by id, keep the posted rows.
5. **Summaries of restricted columns (every backend).** `@Aggregate` totals, `@GroupBy` groups
   and the `@Summary` band of an `@EyesOnly` column are sent only to callers who may read it. A
   band that totals or is keyed by a restricted column is left out whole for the others, and the
   listing is not grouped by that column for them.
6. **Page header (every backend).** A `@KPI`, `@Timestamp` or header badge on an `@EyesOnly`
   field is shown only to callers who may read the field.
7. **Uploads (every backend).** The content type handed to `FileStorage` for a file accepted by
   an extension entry of `accept` (`.png`) is the extension's (`application/octet-stream` when
   unknown), not the request's `Content-Type`. A field accepting a media type, or anything, is
   unchanged.
8. **`bff` sessions (every backend).** A session that has had more than 10 000 handles is revoked
   and the user signs in again; when 10 000 sign-ins are pending, the oldest is dropped.
9. **Urls of REST sources (every backend and renderer).** A template that places a client value
   (`${state.…}`, `${route.…}`) directly after a configured base that has a host and no path is
   refused. Write `${base}/${state.x}`, or give the base a path.
10. **Wizards (.NET, Python, TypeScript).** Moving on from a step, or completing the wizard, with
    a required field empty answers "Fill in the required fields: …" and stays on the step.
11. **Crud save (Python, TypeScript).** Saving the editor of a record that is no longer stored
    answers "This record no longer exists. Reload the list to see the current records." It used
    to insert the record. A refused save no longer changes the stored record.
12. **Async handlers (Python, .NET).** A Python `async def` action, and a .NET action returning
    `Task`/`ValueTask`, has run when the answer is written and its result is the action's answer.
    It used to be sent unawaited.
13. **.NET binding.** A number typed as text is read the way JSON writes one, in any server
    culture (`"1,5"` is no longer read as 15); an enum binds by the name of one of its members.
14. **Python.** A `page` or `size` that is not a number is the default page, not an error.
15. **TypeScript.** A `date` / `dateTime` / `time` field holds a `Date` after binding; a crud's
    date range filter compares the local day the listing shows; the Node and Express adapters
    answer 413 to a request body above `maxBodyBytes` (default 30 000 000 bytes); a method's
    `eyesOnly` / `disabledUnless` is enforced on row, view, field and wizard-completion actions
    (403); a YAML page route with a dot segment is refused.
16. **ConfirmDialog (Java and the YAML path of every backend).** The default confirm text is a
    neutral "OK", not "Save".

### Security

Affected versions are 3.0.0 – 3.1.0 of the Java artifacts (`io.mateu`), of the NuGet packages
(`Mateu.*`) and of `mateu-ui` on PyPI unless a line says otherwise. Each line says who is
affected; upgrade if it describes your application.

**You use step-up authentication** (3.0.17 and later; Java, .NET, Python):

- A confirmation proof could be accepted more than once for the action it was issued for.
- The limit of five failed confirmations per five minutes did not hold for confirmations sent at
  the same time.

**You use file uploads:**

- The per-ticket limit on the number of files could be exceeded by the holder of a valid ticket
  (Java, .NET).
- A field whose `accept` lists extensions stored the file under the content type the client
  declared. Affected if your `FileStorage` later serves stored files under that type.

**You use the `bff` sign-in provider** (3.1.0 only; every backend, default in-memory store):

- Sign-ins started and never finished could keep new sign-ins from completing.
- A session refreshed continuously made the server's memory grow.

**You declare REST sources whose url puts a client value right after a configured base with no
path between them** (`${base}${state.x}`; every backend, the web renderers, React Native, the
IntelliJ plugin's preview):

- The value could change the host the request goes to. For a proxied source the request carries
  the source's configured headers. The usual shape, `${base}/${state.x}`, was not affected.

**You restrict fields with `@EyesOnly` and show them in listings or page headers:**

- The default text search of a `CrudStore` could match on a restricted value when the row class
  has a generated `toString()` (Java).
- A listing sent the total, the groups and the summary band computed over a restricted column,
  and named a restricted group column, to callers who may not read it (every backend; the summary
  band since 3.0.23).
- A sort by a path into a restricted field reached the listing's search (every backend).
- The page header showed the KPI and timestamp of a restricted field (every backend; in .NET,
  Python and TypeScript the header badge too).

**You have listings served by `CrudStore`'s default `find`, or plain `Listing`s** (Java):

- The sort field sent by the client could name a public no-argument method of the row class,
  which was then called on each row.
- An export action ran on a listing that did not offer that export.
- A search that sent no page size returned every row of a plain `Listing` that declares none.

**You have bulk actions (`@ListToolbarButton`) that use the values of the selected rows** (every
backend):

- The method, and the server's check of the button's `enabledWhen`, saw the selected rows as the
  browser sent them rather than as stored. Still the case, and now documented, for hand-written
  listings and stores that cannot find by id: use only the ids there.

**You use wizards on .NET, Python or TypeScript:**

- A step's required fields were checked only in the browser.

**You use cruds on Python or TypeScript:**

- A save at an id that is not stored created the record, also where creating is not offered.
- A save that was refused (validation, read-only field, stale version) could still change the
  record when the store hands out its live objects.

**You run the TypeScript server from source** (not published on npm):

- A YAML page route could name a definition file outside the configured folder, and one route
  listed the catalogue, without signing in.
- `eyesOnly` / `disabledUnless` on a method were not enforced for row, view, field and
  wizard-completion actions.
- The Node and Express adapters read a request body of any size.

### Fixed

- Java core: `Optional<enum|time|UUID>` and `short`/`byte` fields take what the user entered; a
  `List`/`Set`/array of plain values is hydrated as the type it declares; a record is built from
  its state whatever its components are; `MasterDetailLayout` carries its variant,
  `VerticalLayout.hiddenOverflow` is mapped, an `AvatarGroup` with no limit sends none, map markers
  without an id get a stable one, mixed `ButtonGroup` items no longer break partial expansion, null
  chart scales are not sent.
- Web renderers: a listing shows the rows of its latest search; a pending AutoSave or poll tick
  never fires on the view that took the element over; a refused bubbling action no longer hijacks
  the next Save's validation; clearing a field that holds 0 is an edit; the first attachment
  uploaded into an empty File field is recorded; a read-only Amount of zero reads as money;
  read-only fields show human-readable values; one malformed wire node never blanks the renderer;
  an empty TabLayout draws nothing; a popover gives focus back to its trigger; `MENU_ON_LEFT` on a
  phone is an overlay drawer that starts closed; Button and Grid variants reach the Lumo theme;
  layout justification BETWEEN/AROUND/EVENLY is valid CSS; every map marker is drawn; a choice or
  grid field with remote options and none to offer asks once.
- .NET, Python and TypeScript serve definition-only (YAML) pages like Java does (see the three
  entries below).
- Docs: the Micronaut wiring for `micronaut-security` needs an intercept-url-map, or the app
  answers 401/403 on every Mateu route.

### Added

- The cross-renderer × backend conformance matrix, with baselines for Vaadin, Aura, Redwood,
  Primer, UI5, SLDS and React Native (a quality gate of the repository, not a runtime feature).

### Fixed — .NET serves definition-only (YAML) pages like Java does

Found by the conformance matrix's backend contract diff over the component gallery (about 1000
differences, now down to the few listed in the PR); pinned by the YAML corpus cases
`yaml-layout-attributes`, `yaml-display-components` and `yaml-form-field-attributes`.

- `AccordionLayout`/`AccordionPanel`, `FormSection`, `Div` and `KPI` (as a `Stat`) no longer render
  "Unsupported component"; a `Grid`/`VirtualList` with a `page:` sends its rows.
- A `Card` carries its component `title`, `subtitle`, `media`, `header`, `headerPrefix`,
  `headerSuffix`, `footer` and the `variants` it declares (a text title travels as a `Text`).
- Layouts keep `id`/`style`/`cssClasses`, `padding`, `margin`, `spacingVariant`, `justification`,
  alignments, `wrap`, `fullWidth`, `flexGrows`; `FormLayout` its spacings, `autoResponsive`,
  `labelsAside`, `columnWidth`, `expandColumns`/`expandFields`; `TabLayout` `orientation`/`variant`;
  `Tab` `badge`/`lazy`/`shortcut`. An empty tab or split pane travels as an empty `Div` instead of
  failing the page, and a master-detail layout without a master no longer fails it either.
- `FormField` keeps `initialValue`, `autofocus`, `step`, `stepButtonsVisible`, `colspan`, `style`,
  `cssClasses`, `attributes` (a multilingual field gets its `languages`), `link`, `fieldActions`,
  grid `columns` and rich/tree options; `Text` `variants`/`attributes`; buttons and groups
  `iconOnLeft`/`iconOnRight`/`color`; `Form` `header`/`footer`/`avatar`; listing columns `frozen`,
  `valueLabels` and the default alignment; `Breadcrumbs` their `breadcrumbs`; `Icon` maps an
  `IconKey` constant; directory links their `route` and separators.
- An unquoted YAML scalar keeps its type (a number or boolean `initialValue`, chart options);
  record defaults follow Java's (`ProgressBar.max` 0, `Dialog.closeButtonOnHeader` false,
  `Skeleton.count` 0, `MasterDetailLayout.orientation` none — now nullable).
- A seeded page echoes the consumed route (`""` for a mounted page's content load) and a
  `MessagePage` is edge to edge.

### Fixed — Python serves definition-only (YAML) pages like Java does

Found by the conformance matrix's backend contract diff over the component gallery; pinned by the
new YAML corpus cases `yaml-layout-attributes`, `yaml-display-components` and
`yaml-form-field-attributes`.

- `AccordionLayout`/`AccordionPanel`, `FormSection`, `Div` and `KPI` (as a `Stat`) no longer render
  "Unsupported component"; a `Grid`/`VirtualList` with a `page:` no longer fails the page.
- Layouts keep `padding`, `margin`, `spacingVariant`, `justification`, `verticalAlignment`, `wrap`,
  `flexGrows` (also appended to each child's style); `FormLayout` its spacings and `expandFields`;
  `TabLayout` `orientation`/`variant`; `Tab` `badge`/`lazy`; an empty tab and a missing split pane
  travel as an empty `Div`.
- `FormField` keeps `description`, `autofocus`, `initialValue`, `step`, `stepButtonsVisible`,
  `colspan`, `style`, `attributes`, `link`, `fieldActions`, grid `columns`, rich and tree options; a
  multilingual field gets its `languages`. `Text` keeps `variants`/`attributes`; `Button` and
  `ButtonGroup` `iconOnLeft`/`iconOnRight`; `Form` its `header`, `footer` and `avatar`; listing
  columns `frozen`, `valueLabels` and the default alignment; a `Directory`'s links their `route` and
  separators.
- The record defaults of a definition apply (`ProgressBar.max` 0, `Dialog.closeButtonOnHeader`
  false, `MasterDetailLayout.orientation` none); `Icon` maps an `IconKey` constant to its icon name;
  a YAML mapping key such as `on:` stays text; `text: true` reads `"true"`.
- A route's `state:` seeds the page as is (no `<field>-<key>` flattening), the page wrapper echoes
  the consumed route (`""` for a mounted page's content load) and a `MessagePage` is edge to edge.

### Fixed — TypeScript serves definition-only (YAML) pages like Java does

Found by the same gallery diff; pinned by the corpus case `yaml-menus-buttons` (and the three cases
above, which the TypeScript port now passes) plus a TypeScript-only pending case,
`yaml-slot-layouts`, until .NET and Python render it.

- Slot components send their slots as children, not metadata (`Container`, `FullWidth`,
  `Scroller`, `SplitLayout`, `MasterDetailLayout`, `AccordionLayout` panels, `BoardLayout` rows and
  items, `Tab`, `ConfirmDialog`); an absent fixed slot is an empty `Div`.
- A `ButtonGroup` is a `Button` with `children` (split, `items`, sections, separators), in content
  and in toolbars; a `Directory` sends menu options, not components; `KPI` is a `Stat`;
  `AvatarGroup` avatars are `Avatar` records; a `Grid`/`VirtualList` page is `content` +
  `totalElements`; grid columns take their implied data type, stereotype, auto width and alignment.
- `Details.opened`, `CarouselLayout.duration`, `Skeleton.variant`, `Popover.trigger` defaults;
  `IconKey` names; `flexGrows`; no `VerticalLayout.hiddenOverflow` nor `FormField` `min`/`max`;
  `FormField` `style`/`cssClasses` in its metadata and a multilingual field's `languages`; an
  `Element`'s `attributes` never read as a component.
- Action steps `Emit` → `DispatchEvent`, `CloseOverlay` → `CloseModal`, `MarkClean`/`MarkDirty`.
- A route's `state:` is not flattened, the wrapper echoes the consumed route, a `MessagePage` is
  edge to edge, a `Partial` can be named by its file, the record switcher's `value` is a string and
  a navigating button's id is its label's camelCase as Java writes it.

## [3.1.0] - 2026-12-18

### Changed — the browser keeps the Bearer token in memory (3.1)

- **The web client's default token storage is now memory**, not a cookie written by JavaScript.
  Nothing a script injected into the page could read later is left in `document.cookie`,
  `localStorage` or `sessionStorage`. This covers every web renderer: Vaadin (Lumo and Aura), the
  React renderers (Primer, SAP UI5, Salesforce) and Redwood. The built-in `oidc` sign-in keeps its
  refresh and id tokens in memory too; only a non-secret note (provider, expiry) goes to
  `sessionStorage`. A reload therefore signs in again (usually silently at the IdP), and tabs no
  longer share one token.
- New `setAuthTokenProvider(() => token | Promise<token>)` in `mateu`: every request (HTTP, SSE,
  chat, uploads) asks it, and the retry after a 401 asks it again. `resolveAuthToken()` reads the
  current token.
- **Compatibility, for a couple of releases**: a token left in `localStorage`, `sessionStorage` or
  the `__mateu_auth_token` cookie is still read when memory holds none, with one console
  deprecation warning; `configureAuthToken({ storage: 'cookie' | 'localStorage' | 'sessionStorage' })`
  and `<meta name="mateu-auth-token-storage">` still work, with a warning. See
  [Where the token lives](https://mateu.io/java-user-manual/advanced/token-storage/) for the
  migration.
- A token an older Mateu (or the page) left in the readable `__mateu_auth_token` cookie,
  sessionStorage or localStorage is moved to memory and **deleted** there at once (one console
  warning), so an upgraded browser keeps no stealable copy; a leftover JWT that already expired is
  dropped, and `loginOnStart` signs in. `loginOnStart` starts the sign-in at load without waiting
  for a 401 (as before); any token the page holds counts as a session — documented in
  [Sign-in](https://mateu.io/deploy/sign-in/).
- New sign-in provider type `bff` on the web clients: the server is the OIDC client and keeps the
  refresh token behind an HttpOnly `SameSite=Strict` cookie; the page asks
  `…/mateu/auth/bff/refresh` (header `X-Mateu-Bff: 1`) for a short-lived access token at boot,
  before it expires and on a 401, keeps it only in memory, and follows `…/logout`'s end-session
  URL. Native apps never offer it (it is a cookie of the web origin).
- The sign-in probes of every web renderer check that no token is readable from `document.cookie`
  or web storage, and run the `bff` flow (rotation on every refresh, a replayed handle revoking the
  session) against a stub of the server.

### Added — the `bff` sign-in provider on every backend (3.1)

- `mateu.auth.providers.<id>.type=bff` (+ `issuer`, `client-id`, `client-secret`) makes Mateu's own
  server the OpenID Connect confidential client, on Spring MVC, WebFlux, Micronaut, Quarkus,
  Helidon MP and the TypeScript, Python and .NET servers, with the same endpoints under
  `<base>/mateu/auth/bff/` (`<id>/login`, `callback`, `refresh`, `logout`): authorization code with
  PKCE + state + nonce, id token checked (issuer, audience, nonce), the refresh token kept on the
  server, the browser holding an opaque `HttpOnly; SameSite=Strict` handle scoped to that path and
  rotated on every refresh. A replayed handle (past a 10 s grace window for two tabs) revokes the
  whole sign-in and the refresh token at the provider; refresh/logout need `X-Mateu-Bff: 1` and an
  `Origin` of this site. The client secret never reaches the manifest or the page. Sessions live
  in memory by default; several instances need a shared `BffSessionStore` (Java bean, TypeScript
  `bffSessionStore`, Python `bff_session_store`, .NET `IBffSessionStore`). Settings
  `mateu.auth.bff.*`. The cookies are `Secure` by default on every server; only plain http on a
  loopback host (`localhost`, `*.localhost`, `127.x.x.x`, `[::1]`) goes without, or
  `mateu.auth.bff.secure-cookies=false` set explicitly. Parity pinned by `AdapterParityITFoundation.runsTheBffSignInFlow` (5
  adapters), `conformance/client/sign-in.json` and each port's endpoint tests.
  [Docs](https://mateu.io/deploy/sign-in/#bff-mateus-server-is-the-oidc-client).

### Fixed — a new Quarkus project runs the Mateu it was generated for; the first-hour smoke is green again

- The Quarkus starter (and every project the generator makes from it) imports `io.mateu:mateu-bom`
  ahead of the Quarkus BOM. The `quarkus-mateu` 1.2.0 extension brought its own Mateu runtime
  (3.0.6) while the annotation processor generated code for the release the project names, so a
  new project silently ran a months-old Mateu.
- Release smoke (first hour): the probe knows the Quarkus starter opens on Hello (`--home hello`)
  instead of failing on a "Browse products" call to action it never had, and the `micronaut`
  target runs on JDK 25, which Micronaut 5's Maven plugin needs (it stopped on
  `UnsupportedClassVersionError` before compiling). Both targets had failed on every release since
  3.0.20.

### Added — browser security headers by default

- Every backend now sends browser security headers on every response. This covers Spring MVC, WebFlux, Micronaut, Quarkus, Helidon MP, TypeScript, Python and .NET. The defaults:
  - a baseline `Content-Security-Policy`: `object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'`;
  - `X-Content-Type-Options: nosniff`;
  - `Referrer-Policy: strict-origin-when-cross-origin`;
  - a `Permissions-Policy`: camera, microphone and geolocation for the app itself only (so `@PhotoCapture` and voice input keep working); payment, USB and motion sensors for nobody;
  - `Cross-Origin-Opener-Policy: same-origin-allow-popups`.

  These defaults break no Mateu feature: federated remotes, REST sources in direct mode, the Redwood renderer and identity providers keep working. A header the application sets itself (Spring Security, a controller) wins.
- **The strict policy is one property away.** `mateu.security-headers.strict-csp=true` allows scripts and connections only from the app, forbids `eval`, and allows inline styles. Under it, list what the UI loads from elsewhere with `mateu.security-headers.script-src`, `.connect-src`, `.style-src`, `.font-src`, `.img-src` or `.frame-src`. `csp-report-only=true` rolls a policy out first, and `content-security-policy` replaces it entirely.
- Each header can be configured or blanked. `X-Frame-Options` and `Cross-Origin-Resource-Policy` are available but not sent by default. `mateu.security-headers.enabled=false` turns all the headers off. Outside Java, use `MATEU_SECURITY_HEADERS_<KEY>`, `securityHeaders` (TypeScript), `security_headers=` (Python) or `MateuOptions.SecurityHeaders` (.NET).

### Fixed — a page whose collaborator holds an unbuildable library object renders again

- Looking for nested forms' actions now walks below the view (3.0.25), and it instantiated every
  null field it met — including the internals of a library object a view's collaborator holds. One
  whose constructor refuses its defaults (a JSON-schema validator's `SchemaContext`: "Dialect must
  not be null") failed the whole page with "Something went wrong". Below the view, a null field
  that cannot be built is not a nested form: it is skipped.

### Fixed — a map in a grid cell reads as its entries

- A `Map<String, String>` on a row record (a list of records shown as a grid) showed
  `[object Object]`. It now reads `value: 4, max: 5` (an empty map, nothing) on every renderer:
  Vaadin and Aura, Primer, SAP Fiori and SLDS, Redwood, the phone app and the IntelliJ plugin.
  Options, statuses and amounts keep their own reading.

### Added — a weekly dynamic security scan

- An OWASP ZAP baseline runs weekly, and on demand, against the starter demo
  (`demo/demo-spring-boot-starter`) on the latest release from Maven Central. It checks every
  response passively for security headers, cookie flags, CORS and error disclosure. The accepted
  findings are listed with their reasons in `.zap/rules.tsv`, and a `FAIL` rule there fails the run.
  The first scan found no gate-level issue. Missing browser headers in an app without Spring Security
  are recorded as open in the threat model.

### Added — a documented secure development lifecycle

- New page [Secure development lifecycle](https://mateu.io/reference/secure-development-lifecycle/):
  security requirements, a STRIDE threat model of the framework (actions, types, authorization,
  writes, CSRF, credentials in the browser, XSS, errors, remote sources, listings, supply chain) with
  each mitigation and what is left to the application, the review checklist for security-sensitive
  pull requests (now a box in the pull request template), the checks CI runs and the release
  checklist. Linked from `SECURITY.md`.
- Every pull request runs a dependency review (high/critical vulnerabilities, licence allow-list),
  and an OpenSSF Scorecard runs weekly (badge in the README).

### Fixed — the left-menu shell shows the app's logo and title

- `@App(AppVariant.MENU_ON_LEFT)` drew no header, so an app's `@Logo`/`@Title` showed nowhere on
  the Vaadin and Aura renderers. The brand now heads the left menu (a button that goes home, like
  the other variants' brand), whenever the app has a logo or a title. Redwood and the React
  renderers already drew it in their global header.

### Fixed — Primer: the sections drawer behind a pinned page header

- On a page with a sections index, the header pinned at the top (and any pinned `@Section`) was
  drawn OVER the "Sections" drawer and every other dialog. Primer wraps each overlay in a box at
  z-index 1 inside its portal root, so the dialog's own layer only counted inside that box; the
  portal root now sits above the page's layers (`apps/primer/src/index.css`).

### Fixed — federated menus on Primer, Fiori (UI5) and SLDS

- A remote section of the app shell (a `RemoteMenu`, another Mateu app the shell mounts) showed only
  its name on the React renderers: the section band had one button and none of the remote's pages.
  The shell now asks each remote for its app and merges its menu in, with the same rule as Vaadin and
  Redwood (libs/mateu `navTree.mergeRemoteMenus`): a declared label groups the remote's entries,
  `HAMBURGER_SECTIONS` makes each top-level remote one section, a remote that does not answer stays as
  a disabled entry saying so, and a deep link into a remote page shows its section's pages too
  (`react-renderer/shell/remoteMenus.ts`).
- The phone app (React Native) had the same gap in its drawer and now fills remote sections the same
  way. The rule lives once, in the React Native core (`core/remoteMenus.ts`, over libs/mateu's
  `navTree`), and the React web renderers re-export it.

### Added — WebMCP (experimental)

- **`@App(webMcp = true)`** (.NET `[App(WebMcp = true)]`, Python `@app(web_mcp=True)`, YAML
  `webMcp: true`; wire `AppDto.webMcp`): in a browser that implements
  [WebMCP](https://webmachinelearning.github.io/webmcp/) the page offers tools to the browser's own
  AI agent: `mateu_describe_screen`, `mateu_set_fields`, `mateu_run_action`, `mateu_navigate`, and
  one `action_<id>` tool per action on screen. They go through the same code as live UI push: only
  what the user could do, origin `agent`, the "agent operating" notice with Stop. Every web
  renderer: Vaadin, Vaadin Aura, Redwood, Primer, SAP (UI5) and Salesforce (SLDS); the tools are built
  by one rule, pinned by `conformance/client/webmcp-tools.json`. Docs: "Let the browser's agent
  operate the page (WebMCP)" in `reference/agent-operability.mdx`.
- The React renderers (Primer, UI5, SLDS) now tell an agent reading the screen (live UI push or
  WebMCP) the last messages and the window title, and the SLDS "agent operating" strip is no longer
  hidden under the global header.

### Fixed — multi-line listing rows read as one row

- A listing row whose columns run over several lines (`@Line(n)`) read as several rows: a rule
  between a row's own lines, every `Label:` drawn even with no value, and a long value running out
  of the row ("it's not clear what belongs to each booking", 3.0.19). Now, in every renderer: a
  row's lines are one block (the rule is between rows; hover and selection tint the whole block),
  lines 2+ are a muted, smaller sub-line starting under the first data column, a pair with a blank
  value is not drawn (nor a line left empty) and a long value is cut with an ellipsis, its whole
  `Label: value` as the tooltip. Which pairs are shown and their text is pinned by the new client
  corpus `conformance/client/listing-lines.json` (libs/mateu `listingLines.rowLines`, the reference;
  Redwood, React Native and IntelliJ run it).
- Primer, Fiori (UI5), SLDS, React Native and the IntelliJ desktop app now draw `@Line` rows (they
  showed every column on line 1).
- On a `@Compact` page (Vaadin, Aura) the pairs of line 2 were glued together («Ref. Agency:FBDGXS»,
  one pair running into the next): their gaps came from the spacing tokens a compact page shrinks to
  a pixel or two. They are typographic (em) now.
- A group heading row (`@GroupBy`) looked EMPTY when the group column was not the first one and the
  table was wider than the page: its only text sat in the group column, scrolled out of view. The
  heading is now always in the first column, naming the group column when it is another one
  («Currency: EUR (3)») — libs/mateu `listingGroups` (Vaadin, Aura, the React renderers through the
  React Native copy), Redwood and IntelliJ.
- A `@Compact` page keeps the same gutter as any other page (it had none: title and search box sat
  flush against the sidebar — `@Compact` condenses the controls, it is not a page width); only an
  edge-to-edge compact page drops it. A Vaadin/Aura table wider than its page fades at the edge that
  has more columns (an overlay scrollbar shows nothing until the user scrolls).
- One long value no longer pushes a listing's last columns off its card: a TEXT column starts from
  what its header needs and shares the width left (a long value ends in an ellipsis, the whole value
  in its tooltip) instead of growing to its widest value — Vaadin/Aura (libs `columnSizing`), Primer,
  Fiori, SLDS (cells are one line now; the `wrapCellContent` look still wraps) and Redwood (the
  values no longer raise a column's minimum).
- A numeric column's header ends where its right-aligned values end (its sort arrow goes before the
  label) — Vaadin/Aura, SLDS and Redwood; and the Vaadin/Aura search bar lines up with the table
  (it was 3px in, room for a focus ring now drawn inside the bar).

### Added — navigating datasets in depth, phases 4–6: the level switcher (experimental)

- A record crumb right below a collection carries a **▾** (GitHub's `owner / repo ▾`): the rows of
  the listing it was opened from, that listing's own search for the text typed, and the records of
  that level visited recently. Picking one swaps that level and keeps the collections below it
  (`/customers/acme/orders` → `/customers/globex/orders`); a deeper record is dropped. Every
  renderer: Vaadin/Aura, Redwood, Primer, UI5, SLDS, React Native, IntelliJ. One rule,
  `conformance/client/level-switcher.json`, run by libs/mateu, Redwood, React Native and IntelliJ.
- A trail level may carry `siblings` (`[{route, label}]`): a `GeneralOverview` that is a level of a
  trail hands its records to its crumb and stops drawing its own context switcher (Java, .NET,
  Python). Outside a trail nothing changes.
- A cross-renderer UX task drills customers → ACME → order, goes Back, steps sideways and switches
  the customer in the trail (`e2e/tests/ux/ux-tasks.spec.ts`).
- Fixed while writing that task: a listing page (the listing IS the view) draws the trail on
  Primer, UI5 and SLDS too; Redwood shows the automatic previous / next on a record page that holds
  a listing of its own (a customer and its orders); a listing that reads `${route.x}` fetches its
  rows again when the same element is reached under another route (Vaadin/Aura); the automatic
  arrows read "Next: Globex" on the React renderers, like Vaadin.

### Added — navigating datasets in depth, phase 3: Back and sideways (experimental)

- **Back finds a listing as the user left it**: when a row is opened, the client remembers for that
  listing (keyed by its URL with its own query; sessionStorage on the web, per session on React Native
  and IntelliJ) the scroll position and the row opened. Back restores the scroll and focuses and
  marks that row, once — Vaadin, Aura, Redwood, Primer, UI5, SLDS, React Native, IntelliJ.
- **Automatic previous / next**: a record page that declares no peer navigation and was opened from a
  listing gets ‹ › arrows from that listing's page as remembered (its filters, sort and page); at a
  page edge the arrow asks the listing's own search for the adjacent page (a REST source again, or
  the server `search`) and lands on its first or last record. Declared `PeerNavigationSupplier` /
  `peerNav:` still win; a cold deep link shows nothing. The rule is pinned by the new client corpus
  `conformance/client/sideways.json`, run by libs/mateu, Redwood, React Native and IntelliJ.
- Fixed: a listing reading `${route.x}` that was drawn again from the cached structure (Back to a
  page seen before) fetched its rows before the route scope arrived and stayed empty
  (`/api/customers//orders` → 404); it now fetches again once the route scope is known.
- `demo/demo-drilldown`: 40 customers (Back keeps the scroll) and a dozen ACME orders five to a page
  (the arrows cross pages).
### Added — navigating datasets in depth, phase 2: the trail (experimental)

- **The trail**: a page reached through nested routes carries `_trail` in its view's data — one
  `{route, label, kind}` per level of the path (`Customers › ACME Corp › Orders › Order 1001`),
  built by the server from the route chain (Java `RouteTrail`, .NET `SyncHandler.Trail`, Python
  `routed_tabs.trail_of`). A level is named only from cheap sources: the route's new `title:`, else
  its layout's title, else its view model's title — text, or a template over `${route.x}`. A title
  that reads data is left to the client, which names the level with the title the user saw on its
  page, else its id. `kind:` (`collection` | `record`) on the route, `@Level(LevelKind)` (.NET
  `[Level]`, Python `@level`) on a view model, else inferred. New conformance case
  `trail-deep-path`; the routed-tabs goldens carry the trail.
- Every renderer draws it as its breadcrumb — Vaadin and Aura (page headers and a listing that is
  the page), Redwood, Primer, UI5, SLDS, React Native, IntelliJ — with the menu path kept in front
  when the first level is a menu entry; declared breadcrumbs still win. Pinned by the new client
  corpus `conformance/client/trail-crumbs.json`.
- Web: a structure painted from the client cache keeps its route scope (`_routeParams`), so its
  sources no longer fire with `${route.x}` empty before the server answers (a breadcrumb back to a
  level visited before asked for `/customers/.json`).
- `demo/demo-drilldown` names its levels (`title:` on the routes).

### Added — navigating datasets in depth, phase 1 (experimental)

- **`display: page | slot`** on a child route (`routes.yaml`, `RouteEntry.display`, .NET
  `RouteEntry.Display`, Python `display`): a `page` child is its own page — a level the user drills
  into — never one of a record master's tabs, and a deep link to it is not rendered by the master.
  Default: `slot` under an `@App(TABS)` master, `page` otherwise, so nothing that exists changes.
  Generated schemas (`routes-schema.json`, `specs-schema.json`) gained it (an enum).
- **The `route` scope**: `${route.<name>}` reads the path parameters of every level of the route a
  screen answers, in titles, texts, source urls/headers/bodies (direct and proxied, never in the
  origin), `rowRoute`s and rules, on every renderer and in the three backends. Servers send it in
  each view's data under the reserved key `_routeParams` (the routed-tabs and definition path-param
  conformance goldens carry it). `state` keeps carrying path parameters.
- **Relative row routes**: `rowRoute: ./${row.id}` / `../…` (and `@RowRoute`) resolve under the
  route on screen. A bare template keeps its mount-root meaning unless the route table declares its
  reading under the current route — then the server sends it as `./…`. Values are percent-encoded
  path segments on every renderer (React Native and IntelliJ sent them raw); a dot segment from a
  value opens nothing. Pinned by the new client corpus `conformance/client/row-routes.json`;
  `expressions.json`, `source-templates.json` and `route-params.json` gained route-scope cases.
- Redwood: a `rowRoute` reads `${state.x}`, `${data.x}` and `${route.x}`, not only `${row.x}`; a
  listing's title and subtitle are interpolated.
- Demo `demo/demo-drilldown` (:8625): customers → a customer → its orders → an order → its lines.

### Changed — a collection-detail page navigates a dataset: a list, or a tree

- The collection of a **collection-detail page** is now THE listing every renderer draws (wire
  `Crud`), not a hand-made card queue: its `list` layout for a flat dataset, its `tree` layout as soon
  as rows have `children` — the same contract either way. Java `CollectionDetail` gains the
  (additive) hooks `childrenOf(row)`, `selectable(row)` (a group that only expands),
  `matches(row, searchText)` (the search keeps the ancestors of every match) and `titleLabel()`;
  .NET (`ChildrenOf`, `Selectable`, `Matches`) and Python (`children_of`, `selectable`, `matches`)
  emit the identical wire (conformance cases `collection-detail`, `collection-detail-tree`,
  `collection-detail-tree-view`). The rows
  travel in `data.collection`, a row opens through the listing's own `view`, the counter
  (`listLabel`) is the listing's subtitle and `allRowsVisible` drops the pager. `selectCollectionItem`
  keeps working.
- A YAML `template: CollectionDetailPage` takes a tree `Listing` in its `list` slot: the row whose
  `rowRoute` is the page is the selected one, `viewable: false` rows only expand.
- Every renderer draws the listing's tree as a real tree (expand/collapse, the WAI-ARIA tree /
  treegrid keys, `aria-expanded`/`aria-level`, the open row marked, focus kept on the opened row
  across the round trip): **Vaadin** Lumo and Aura (vaadin-grid tree: a click on a row's TEXT now
  opens it — it was taken for the caret —, `rowRoute` and `viewable: false` honoured, a headless
  navigation tree has no View cell; the DS-neutral tree is a keyboard treegrid), **Redwood**
  (`oj-sp-collection-detail-page` again for the Java archetype, the listing body's tree with
  treegrid roles and keys), **Primer** (TreeView), **UI5** (`ui5-tree`; a node's label no longer
  carries its whole subtree's text), **SLDS** (tree blueprint), **React Native** (indented
  collapsible tree) and the **IntelliJ** plugin (JTree reading the listing's own rows).
- Generic listing rules that fell out of it: a REST-sourced tree keeps each row's `viewable`; a
  listing whose columns are all unlabelled has no header row and no column chooser;
  `allRowsVisible` on a single page drops the pager.

### Added — a UI from an OpenAPI document (experimental)

- **`mateu-openapi`** (`io.mateu:mateu-openapi`) + the Maven goal
  **`mateu-bundle:ui-from-openapi`** (`-Dopenapi.spec=<url or file>`, `openapi.overrides`,
  `openapi.out`, `openapi.dryRun`, `openapi.force`) and a command line (`OpenApiUiCli`): reads an
  OpenAPI 3 document and writes ordinary `specs/ui` YAML — mount, app shell, routes, sources and,
  per collection, a listing, a record page, an edit and a create form; sub-collections and item
  actions; filters, search, sort and paging (page/size, offset/limit) read off the query
  parameters. Calls are proxied by default, the API's credential is a server secret. An overrides
  file (with a JSON Schema) changes what the document cannot say. Deterministic output; a file
  without the generated header is never overwritten. Demo `demo/demo-openapi` (:8606, the Star
  Wars API). Docs `define/yaml/from-openapi`.
- **A refused write marks the fields its answer names**: a REST call refused with a problem+json
  (or `errors`, `fieldErrors`, `violations`, FastAPI `detail`…) puts each message under its form
  field, direct or proxied, on every renderer; a proxied failure carries them as
  `_restfetchError.fieldErrors` (additive). Same rule in Java, .NET, Python and every client,
  pinned by `conformance/client/service-errors.json`.
- `conformance/client/source-templates.json`: offset paging, one-based pages and Spring sort cases.

### Fixed

- A CRUD whose row is a Java **record** with a version field (`@Version`, or JPA's / Spring Data's)
  could not save an edit ("Something went wrong": `IllegalAccessException: Can not set final …
  field version`). The optimistic lock set the version on the incoming entity, which a record's
  final field refuses; it now rebuilds the record through its canonical constructor. New
  `OptimisticLock.checked(…)` / `bumped(…)` return the entity to save; `check` / `bump` are
  deprecated (they mutate in place). Saves, inline edits, the stale-version conflict dialog and its
  overwrite work on records like on classes. Also: a record component the state never carries
  (`@JsonIgnore`) now keeps its stored value on an edit, and an inline edit of a row whose version is
  `@Hidden` is checked against it again (the version was dropped with the hidden columns, so a stale
  inline edit saved over the newer record — classes too).
- A definition-only YAML page whose route `data:` names a **proxied** source stayed empty: the
  server had nothing declaring that source and answered `{}`. The route's own `data:` (from the
  server's route table) now answers it — Java, .NET and Python.
- Vaadin/Aura: going from one YAML listing to another through the menu carried the first one's
  search over to the second (every YAML page shares one server-side type, so the reused element
  took the new page for the same view). A YAML page's identity now includes its structure hash.

### Added — step-up authentication (experimental)

- **`@StepUp(maxAge, method, actions)`** (.NET `[StepUp]`, Python `@step_up`; YAML `stepUp:` on a
  `sources.yaml` entry): the server holds the action right before it runs until the request carries
  a proof it issued — signed, single use, bound to the caller, the view, the action and the payload,
  valid for `maxAge`. Without one it answers a `StepUpRequired` command with a challenge; every
  renderer asks the user ("Confirm it's you"), sends the answer to the reserved `_step-up-verify`
  and repeats the request with `X-Mateu-Step-Up`. Providers: built-in TOTP over the app's
  `TotpSecrets`, or the app's `StepUpProvider` (password, SMS, OIDC re-login). On a class,
  `actions` names a CRUD's writes. Anonymous callers are refused; failures are limited. Setting
  `mateu.step-up.secret`. Demo `demo/demo-bank` (:8650). Docs: `advanced/step-up`.

### Added — actions on a field (experimental)

- **`@FieldAction(method, label, icon)`** (repeatable, any field; .NET `[FieldAction]`, Python
  `FieldAction()`): buttons drawn after a field's control that run a method of the declaring class.
  The method may take a `FieldActionEvent`: field, value held in the browser, language on screen,
  origin. On the wire: `FormFieldDto.fieldActions`; conformance cases `field-actions` /
  `field-action-run`. Docs: "@FieldAction" in `annotations/actions.md`.

### Added — multilingual fields (experimental)

- **`@Multilingual(languages, multiline, translatable, autoTranslate)`** on a `Map<String, String>`
  (.NET `[Multilingual]` on a `Dictionary<string, string>`, Python `Multilingual()` in `Annotated`):
  one field holding a text per language. Every renderer draws a language switch (UI language first,
  else the main one), "show all languages" and, when the app registers a translator
  (`TextTranslator` / `ITextTranslator` / `add_mateu(text_translators=…)`), Translate and an
  automatic mode. A translation never overwrites what a person wrote. Languages default to a
  `LanguagesSupplier`, else `mateu.languages` (.NET `MateuOptions.Languages`, `MATEU_LANGUAGES`),
  else English. Required = a text in the main language, checked in the browser and on the server.
  Wire: stereotype `multilingual` + attributes; reserved action `translate-<field>`; conformance
  case `multilingual-field`. `@FieldAction` on such a field also receives `_language`.
  Docs: `ux-patterns/multilingual-fields.md`.

### Fixed

- **A capability listing keeps its own `@SubscribeTo`** once promoted to the crud mediator (Java
  `CrudTriggersBuilder`; .NET and Python listing mappers): only `@Trigger` was read, so a listing
  that subscribed to the app's own event (a Move dialog closing) never searched again.
- **A selected listing row with a `@Multilingual` column** is rebuilt with `{language: text}`. Java
  threw "argument type mismatch", .NET and Python wrote the cell text into a map field. A record
  component typed `Map` filled from a map no longer comes back `null` (Java).
- **React renderers (Primer, UI5, SLDS)**: a field with `@FieldAction` buttons is one item of the
  form grid. Before, the field and its buttons were two cells, so the field took half the row.

### Added — the Vaadin renderer with Vaadin's Aura theme (`io.mateu:mateu-vaadin-aura`)

- **A second Vaadin renderer jar**, `io.mateu:mateu-vaadin-aura`: the same app as `mateu-vaadin`,
  built from the same sources (`apps/vaadin-aura`, `vite build --mode aura`), with Vaadin 25's
  **Aura** theme (`@vaadin/aura`, Apache-2.0; its Instrument Sans font is OFL-1.1) instead of Lumo.
  Pick it by dependency — Maven/Gradle, `MapMateu(ui:)` / `MATEU_UI` (.NET), `add_mateu(ui=)`
  (Python), a static bundle or a CDN — and `renderer: aura` in `project.yaml`; every New Project front
  door offers it on every Java runtime.
- Aura reaches the components inside Mateu's shadow roots (its rules are adopted there, minus the root
  token blocks), Mateu's own components follow Aura's tokens through a `--lumo-*` → Aura bridge, the
  theme toggle sets Aura's colour scheme, and the embedding firewall re-declares Aura's root tokens on
  `<mateu-ui>`. Brand it with Aura's tokens (`--aura-accent-color-light`, `--aura-base-radius`…) on
  `html, html mateu-ui, html mateu-ui[theme]`. It names itself `vaadin-aura/<version>` in
  `X-Mateu-Renderer`.
- The Lumo renderer is unchanged. CI job `renderer-vaadin-aura` builds the Aura jar from source and runs
  the renderer-agnostic specs, the shared accessibility spec (axe wcag22aa), the slow-network, sign-in
  and theming-isolation probes against it. Docs: `design-systems/vaadin-aura`.

### Added — offline gaps closed (experimental)

- **Redwood works offline** for an app that declares offline data: the same machinery as the other web
  renderers (same copy per UI and person), loaded as one module through Redwood's own transport, with the sync
  indicator and the offline band. Not covered: reloading with no network (the runtime comes from Oracle's CDN),
  embedded mode and files chosen offline.
- **Desktop**: `@Action(offline = QUEUE)` is kept for later and sent once, in order, by the sync; listings mark
  rows "Not synced".
- **Sync on its own**: an open offline UI syncs again 15 minutes after its last sync on every client (the leader
  tab on the web). On the phone an OS background task also syncs the UIs held in memory. It adds native modules
  (`expo-background-task`, `expo-task-manager`): app **1.2.0**, which needs a store build.
- **React renderers**: no flash of "No connection — changes will not be saved" when an app that works offline is
  reloaded with no network.

### Added — where an action came from (experimental)

- Every action request carries its origin (`kind`, `controlId`, `fieldId`): Java `HttpRequest.actionOrigin()`,
  .NET `RunActionRqDto.Origin`, Python `request.origin`. Client data, never an authorisation input. Docs:
  "Where an action came from" in `annotations/actions.md`.

### Fixed

- A navigable tree listing opens the record when the node is clicked (or Enter) on Vaadin and IntelliJ.
- .NET and Python: a `Navigable` view that answers a URI navigates there, as in Java.

### Added — offline operation in the browser (experimental)

- **The Vaadin web renderer works offline** for an app that declares offline data, exactly like the phone:
  listing, search, opening a record, create / edit / delete answered in the browser when the server cannot
  be reached, the same sync when it can (push in order with `Idempotency-Key`, then pull), conflicts resolved
  in a `RecordMerge`. Reloading or opening the page with no network works (the existing PWA service worker
  serves the page; the offline client hands it its worker and `.wasm`).
- **Storage**: official SQLite compiled to WebAssembly (`@sqlite.org/sqlite-wasm` 3.54.1, Apache-2.0) in a
  dedicated worker on the Origin Private File System (`opfs-sahpool`, no COOP/COEP needed) — the phone's own
  store, schema and queries. One database per origin + UI + signed-in person; tabs share it through a Web
  Lock, one leader tab syncs (`BroadcastChannel` for the others). Fallback when the browser cannot run it: a
  sealed IndexedDB snapshot, one tab at a time.
- **Encrypted at rest** with non-extractable WebCrypto keys kept in IndexedDB: AES-GCM per stored value,
  HMAC for indexed values. The docs say it plainly: a shared computer is not a safe place for offline data.
- **UI**: a sync indicator in the app header (synced · syncing · N pending · N need attention), a Sync panel
  (pending in order, refusals with Try again / Edit / Discard, conflicts → Resolve, the data kept, Sync now),
  the connection banner says how old the data is and whether the record is "Not synced", listing rows changed
  here carry "Not synced". Six languages, accessible (named controls, a modal dialog, live announcements).
- **Lazy**: the whole client (~105 KB, plus the SQLite worker and its 880 KB `.wasm`) is its own chunk, loaded
  only for an app that declares offline data; the eager entry grows ~5 KB gzipped (the choke point, the header
  tag, the "Not synced" mark) and stays within the bundle budget. Under a CSP, add `'wasm-unsafe-eval'` (else:
  the IndexedDB fallback).
- The device layer (SQLite store, databases, session, texts, local files) moved from React Native to
  `libs/mateu` (`infra/offline`): one implementation for the phone and the web; the app re-exports it.
- **The React renderers work offline too** (Primer, SAP Fiori / UI5, Salesforce / SLDS — previews): the
  React Native core they run on already answered covered requests from `session.offline`; in the browser
  that session is now the same OfflineSession over the same SQLite-in-WebAssembly copy, WebCrypto keys,
  leader tab and service worker (one copy per UI and person, shared with the Vaadin renderer). The boot load
  goes through it (a page opened with no network opens from the copy). Each shell shows the sync indicator
  with its header controls (a Primer header button, an item of SAP's shell bar, a Salesforce global action),
  an offline line under the header, the Sync panel and RecordMerge in its design system's dialog, and
  "Not synced" on changed listing rows; a file chosen offline is kept and uploaded at sync. Lazy like
  Vaadin's: the eager entry grows ~3 KB; the client, its UI, the SQLite worker and `.wasm` load only for an
  app that works offline, which also hands the service worker every file of the renderer (packaged list
  `assets/mateu-<renderer>-assets.json`), so a screen whose chunks were never loaded online opens offline.
- **Redwood** (Visual Builder): see "offline gaps closed" above.
- Fixed on the way: the SAP renderer's lookups (and every single-choice select panel) could not pick an item
  (`ui5-list` was given UI5 1's `SingleSelect` mode; UI5 2 calls it `Single`).
- Docs: `deploy/offline-on-the-web.md`. Probe: `e2e/web-offline-probe.mjs` (`RENDERER=vaadin|primer|ui5|slds`,
  34 checks each).

### Added — offline operation on the desktop (experimental)

- **The desktop app (and the IntelliJ plugin) works offline** with the same protocol: a Kotlin port of the
  engine held to the shared corpora (`offline-search.json`, `offline/sync.json`). SQLite on disk
  (`sqlite-jdbc` 3.54.1.0, Apache-2.0) in the IDE's config folder, one database per UI and person,
  every stored value encrypted (AES-256-GCM, index values HMAC) with a key per database in the OS
  password safe; sign-out locks it, removing the UI deletes it.
- Listing, search, record pages, create / edit / delete and YAML pages over REST sources answered from
  the copy when the server cannot be reached; sync on opening, connection back, window focus and Sync
  now. A status bar indicator and a **Mateu Sync** tool window (pending, refused with Try again /
  Discard, conflicts → RecordMerge, last sync per dataset). Six languages.
- Known limit on the desktop: with an opaque
  (non-JWT) access token every person of one OS account shares one copy. Guide:
  `native/offline-desktop.md`.

### Added — offline operation and sync on the phone (experimental)

- **Work with no signal, sync later.** An app declares what goes offline in one place,
  `specs/ui/offline.yaml` (`type: Offline`; code twin `OfflineManifestSupplier` on the app class;
  `@OfflineDataset` / `@Offline` / `OfflineDatasetSupplier` as shorthands, YAML > supplier > annotations):
  **datasets** that travel down, up or both, and the **screens** (`AutoCrud`, capability listings) that keep
  working on them. The React Native app downloads them to an encrypted SQLite database (SQLCipher) per UI and
  signed-in person, answers listing, search, record pages, create, edit and delete on the device, and syncs
  when the connection is back: changes pushed in order with their `Idempotency-Key`, then pulled from an opaque
  cursor. Sync indicator, Sync screen, "Not synced" marks, stale and first-use lines.
- **The port is the app's**: `SyncSource<T>` (`pull` / `push` / `estimate`, `io.mateu.uidl.offline`), with a
  zero-code default `CrudStoreSyncSource` over any `CrudStore` (and over an `AutoCrud` named as a source).
  Every push is checked like an online save (write gates, client-writable fields, bean validation); unreadable
  fields never leave the server.
- **Ids made on the device** (UUID v7) are kept by the server; a dataset without a UUID key cannot create
  offline (one WARN at startup). **Conflicts** (`@Version`): `ASK` (default, resolved in a `RecordMerge`),
  `MERGE_FIELDS`, `SERVER_WINS`, `CLIENT_WINS`. **Photos** in `fileFields` are uploaded through the app's
  `FileStorage` at sync time, with a ticket asked then (`_offline-upload-ticket`).
- Wire: reserved app-level actions `_offline-manifest`, `_offline-pack`, `_offline-pull`, `_offline-push`,
  `_offline-upload-ticket` on `/mateu/v3/sync`, and `AppDto.offline`. Same behaviour in .NET (`[OfflineDataset]`,
  `ISyncSource<T>`, `CrudSyncSource<T>`) and Python (`@offline_dataset`, `SyncSource`, `CrudSyncSource`), pinned
  by `conformance/offline/sync.json`; offline search pinned by `conformance/client/offline-search.json`.
  `mateu-test` simulates a device (`MateuTest.device(app)`). Demo: `demo/demo-field-service` (:8690).
  Docs: `native/offline-operation`, `native/offline-walkthrough`, `reference/offline-sync-protocol`.

### Added — Redwood closes its last gaps with the web renderer

- **Record presence** (`@App(presence = true)`): the Redwood renderer shows who else is viewing or editing the
  record in the page header, reports this tab on the same `_presence` action and reads changes from the
  `_live-updates` stream and other tabs (same storage key as Vaadin, so both renderers interoperate).
- **Large file uploads** through the app's `FileStorage`: a `fileUpload` field with a ticket streams the bytes to
  `POST /mateu/v3/upload` (or the pre-signed target, falling back to streaming on 404), with progress, Cancel,
  `multiple` fields and the `mateu-file:` value; without a store the data-URI fallback is refused over `maxBytes`.
- **Moving without dragging** (WCAG 2.5.7): a `DropZone` offers "Move the selected rows here (n)" for the rows
  selected in the listing, and a `PlanningBoard` gets a tool row under the chart (pick a block, one day
  earlier/later, previous/next row, shorter/longer, arrow keys, Apply/Enter) that sends the same action a drag
  would.

### Added — the web renderers deploy to a CDN or any static host

- **Each renderer jar ships a deployable `static/index.html`** (`io.mateu:mateu-vaadin`, `io.mateu:mateu-redwood`)
  next to the server template `_index.html`: no template markers, aimed at the page's own origin. Upload the
  jar's `static/` folder to any CDN or static host; the recommended setup proxies `/mateu/*` to the backend
  (same origin: no CORS, cookies work). Both pages are written from `_index.html` by one script,
  `scripts/static-site-page.mjs` (Vaadin `npm run copy`, Redwood `scripts/copy.mjs`), and pinned by
  `scripts/static-site-page.test.mjs`. Redwood's page runs in hosted mode (hash routes, no rewrite rule needed).
- **One place for the backend's address**: `<meta name="mateu-backend" content="https://api.example.com">` in that
  page, read at startup by both renderers (libs/mateu `pageBackend.ts`, Redwood `poc/mount.mjs`). Empty or absent
  = same origin; the backend allows the site with `mateu.cors.allowed-origins`. A page a backend serves keeps
  its `<mateu-ui baseUrl>` / Redwood mount exactly as before; the tag is never read there. The demo trick of
  patching `mateuBaseUrl` into the compiled Redwood bundle is no longer needed.
- A backend never serves the deployable page: Spring Boot would have served it as its welcome page at `/` (and
  as `/index.html`) in an app with no UI at the root, and so would Micronaut and Helidon MP with `static/` mapped at
  the root (the Micronaut starter's `micronaut.router.static-resources`), so those adapters answer 404 there as
  before (`DeployablePage`; `DeployablePageFilter`, `DeployablePageWebFilter`, `MateuDeployablePageFilter`, the
  Helidon routing filter); Quarkus never reaches the file, and the .NET and Python ports never serve it. Pinned on
  all five adapters by `AdapterParityITFoundation.neverServesTheRenderersDeployablePage`.
- The Vaadin renderer says that a proxy cut a streamed answer when an SSE request comes back as a `502`/`503`/`504`
  gateway page instead of Mateu's JSON (it used to show the page's HTML as the error text): new chrome text
  `streamCutByProxy`, six languages.
- Guide: [Deploy a renderer to a CDN or static host](https://mateu.io/deploy/renderer-on-a-cdn/) (Netlify, nginx,
  CloudFront, Cloudflare; what a proxy costs, and why long-lived streams need a proxy that streams or the direct
  path). Browser check `e2e/cdn-site-probe.mjs` over `e2e/cdn-static-server.mjs`.

### Changed — the Quarkus starter is the quarkus.io blog sample, on the Quarkiverse extension

- `starters/quarkus` depends on **`io.quarkiverse.mateu:quarkus-mateu`** (1.1.0: the runtime, REST + Jackson, the
  Vaadin renderer and native support in one dependency) instead of `mateu-quarkus` + `mateu-vaadin` + Quarkus REST. It
  is the sample of the Mateu post on the Quarkus blog: an `@ApplicationScoped` `ProductStore` injected into
  `Products`, a `Hello` page whose button calls a CDI bean (`Greetings`), `@Status` on the product's status, and the
  shell opens on `hello`. The generator's dashboard template brings its own `Products`/`ProductStore` (it reads the
  store statically), and the templates that replace the shell drop `Hello`/`Greetings`. The Quarkus setup page now
  recommends the extension.

### Added — GraalVM native image on Spring Boot and Micronaut

- **A Mateu app builds as a native executable with no reflection configuration**:
  `mvn -Pnative native:compile` (Spring Boot), `mvn package -Dpackaging=native-image` (Micronaut).
  `mateu-core` ships `MateuNativeImageFeature` + reachability metadata
  (`META-INF/native-image/io.mateu/mateu-core/`): Mateu's own classes and every class of the app's
  classpath entries that refer to Mateu (or carry `specs/ui`) are registered for reflection, with
  their arrays, the arrays commons-beanutils creates, the renderer assets, `specs/`, the PWA files,
  the validation bundle and the request proxy. Quarkus keeps its extension (quarkus-mateu); the
  feature stands aside there. Verified on the Spring Boot and Micronaut starters (forms, CRUD,
  validation, YAML screens, Vaadin and Redwood); CI workflow `native.yml` builds both native and
  smoke-tests them. Docs: `deploy/native-image.md`.

### Changed — saved views say which one is on (Vaadin and Redwood)

- **The listing names the saved view it is showing**: the views button reads the view's name
  («Kettles») instead of «Views» while the conditions are exactly that view's (same rule in both
  renderers: unset values dropped, key order and a multi-value's order or comma-joined form
  ignored), and the list marks it with ✓. Saving a view shows a toast («View “Kettles” saved»,
  also announced to screen readers) and, on Vaadin, closes the panel so the button shows it.
- **Redwood can now delete a view and make it the default from the menu** (with a view on: «Open
  with this view» / «Don’t open with this view», «Delete view …»), which Vaadin already offered.

### Fixed

- **Micronaut native on Linux: browsers never finished loading the UI.** Netty (Micronaut's HTTP
  server) writes some responses through shared memory arenas on Linux, which a native image only
  supports with `-H:+SharedArenaSupport`; without it every such response logged
  `UnsupportedFeatureError` and the page hung (curl, and so the native smoke test, did not notice).
  `mateu-micronaut` now passes the option itself (`META-INF/native-image/.../native-image.properties`),
  so apps need no change. The native smoke test fetches the page's scripts and styles like a browser and
  fails on `UnsupportedFeatureError`.

- **Redwood: a listing with a default saved view (★) never finished loading** when opened from the
  menu: the chain re-applied the view for ever (it tested the bare route, which never carries the
  query), each time through an awaited `mateuNavigate` event. It now tests the full target and
  navigates in the chain itself.

- **Redwood: the last row of a listing was cut off with the bottom navigation** (an app whose menu
  is the tab bar at the bottom). Spectra's content card has `margin: -40px 0`; the content area
  zeroed its bottom padding when the bottom bar is shown, so the page was 40px shorter than what it
  drew. It now keeps 40px there.

- **YAML-declared mounts in a native image**: `SpecsIndex` found no `type: UI` file there (it walked
  `file:` and `jar:` resources only; a native image serves them as `resource:`), so a YAML app had no
  mount and every screen was "Page not found".

### Added — Micronaut 5

- **Micronaut 5 is supported** next to 4.10: the same `mateu-micronaut` jar serves both. CI runs
  the adapter's suite (the adapter parity contract over real HTTP included) against the Micronaut 5
  platform as well (`-Pmicronaut5`, job `micronaut-5`, JDK 25). `starters/micronaut` is on
  Micronaut 5.2.7 / Java 25. Micronaut 5 needs Java 25 and, with Maven, 3.9.10 or later (its
  enforcer rule `checkSnakeYaml` fails to load on 3.9.9).
- **No configuration for the renderer's assets on Micronaut.** The adapter serves `/assets/…`,
  `/_redwood/…`, `/version_<n>/…` straight from the renderer jar (`MateuRendererAssetsFilter`,
  with ETag / Last-Modified revalidation), like the Quarkus adapter. The
  `micronaut.router.static-resources.*` mapping apps used to need still works and can go.
- The New Project generator offers the **Redwood renderer on Micronaut**.

### Fixed — what Mateu's artifacts bring into an app

- **Lombok no longer reaches apps.** `mateu-dtos` declared it with compile scope, so it landed on
  every app's runtime classpath and — through the `mateu-annotation-processor-*` jars — on its
  annotation processor path, where it ran over the app's own sources. It is now `provided`
  everywhere; an app that uses Lombok declares it itself, as usual. **Upgrade note**: an app whose
  code uses Lombok but lists it only on `annotationProcessorPaths` (not as a dependency) compiled
  thanks to that leak and now fails with `package lombok does not exist` — add
  `org.projectlombok:lombok` with `<scope>provided</scope>` (Spring Boot manages its version). And
  an app that declares its own `annotationProcessorPaths` but leaves Lombok out of them (Micronaut
  apps typically do) ran Lombok only because Mateu's processor brought it: add Lombok to that list,
  or `log`/getters/builders are "cannot find symbol".
- **`com.google.code.findbugs:annotations` (LGPL) no longer reaches apps.** The parent pom and
  `mateu-uidl` declared it with compile scope; no Mateu source uses it. Now `provided`.
- The controller generated for Micronaut no longer makes javac warn "@Nullable on primitive types"
  (the client-log endpoint's body).

### Added — release check for the phone app's over-the-air updates

- The `ota` release job warns (annotation + step summary) when the app version it publishes the
  update for is not live in a store yet (`scripts/ota-store-check.mjs`: the App Store's public
  lookup, `frontend/app/react-native/store-versions.json` for Google Play). Since the app moved to
  1.0.1 (a native module), the updates of 3.0-rc.2, 3.0.0 and 3.0.1 reached no phone installed from
  a store, with every job green: those installs stay on their JavaScript until the 1.0.1 store
  builds are live.

### Fixed — Redwood

- **A remote whose own routes already live under its mount prefix** (a `RemoteMenu` field named
  like the remote's top group: field `intranet`, remote routes `/intranet/avisos`…) is asked for
  those routes as they are. The Redwood renderer took the prefix off, the remote answered NotFound
  and every section of such a shell was "Page not found" (the Vaadin renderer was right).

### Fixed — Redwood

- **A MicroFrontend or `@Subresource` inside a titled `@Section` is drawn once it loads.** Spectra's
  `oj-sp-section` paints the section's `sectionItems`, a copy of its atoms taken before the island
  loaded, and `withSubresources` only filled `items`: the remote answered 200 and the section stayed
  empty (no error, nothing in the DOM). Both lists are filled now. Test in `test-explorer-islands.mjs`.

## [3.0.1] — 2026-11-16

### Added — Spring Boot starter

- **`io.mateu:mateu-spring-boot-starter`** — one dependency (plus the `mateu-annotation-processor-mvc`
  processor) gives a Spring Boot app Mateu on Spring MVC with the Vaadin renderer. It brings
  `spring-boot-starter-webmvc` without a version, so the app's Boot BOM decides, and in `mateu-bom`.
  Demo `demo/demo-spring-boot-starter` (Maven and Gradle), checked in CI against Boot's dependency
  management. Docs: "The simplest way: the Spring Boot starter" in the Spring MVC setup page.
- **IDE completion for `mateu.*` settings**: `mateu-mvc-core` ships Spring configuration metadata for
  48 user-facing settings (types, descriptions, defaults), pinned by `SpringConfigurationMetadataTest`.
- The annotation processors answer `SourceVersion.latestSupported()`: javac no longer warns
  "Supported source version 'RELEASE_8' … less than -source '21'" on every build.

### Added — pin the app's language

- **`mateu.locale`** (env `MATEU_LOCALE`; .NET `MateuOptions.Locale`; Python
  `add_mateu(locale=…)`): a BCP 47 tag (`es`, `pt-BR`) that every request gets as its UI language
  instead of the browser's `Accept-Language` — `AppDto.locale` (so `<html lang>`, the client
  chrome and money formatting), the server's built-in texts, the not-found page, validation
  messages and `${i18n.…}`. The Java served page carries it on `<html lang>` from the first byte. An
  app's own `Translator.locale(...)` still wins; unset = unchanged; an invalid value is ignored with
  one warning. Docs `advanced/i18n.md#pin-the-apps-language`.

### Fixed — listings and menu addresses

- **A delete on a searched listing keeps the search.** The refresh after a delete, its Undo or a row
  action also pushed the listing's bare path to the history, which dropped the search text, filters,
  page and sort from the address, and the listing searched again without them.
- **A delete drops its selection.** The row that moved into the deleted one's place showed selected
  (and Delete stayed on); the Undo brought the restored row back selected. Vaadin keeps only the
  selected rows still on screen, matched by id; Redwood unchecks the table when the listing searches
  again (its next Delete would have sent the wrong row).
- **Columns that cannot be edited in a row are no inline editors**: `@EditableOnlyWhenCreating`,
  the record's id (`@PrimaryKey`, else `id`), `@GeneratedValue` and `@Version`, besides `@ReadOnly`.
  The cell took typing and the edit was silently lost. Java, .NET and Python.
- A listing's own empty message (`new ListingData<>(page, "Pick a warehouse on the header")`) is
  shown: it travels in the search answer's data, and Vaadin, Redwood, React Native and the IntelliJ
  plugin read only the state or the metadata, so they kept showing the default text.
- An `Amount` row field of a listing is a money column (dataType `money`, right-aligned), written
  in the amount's own locale and currency; it used to read "[object Object]" on the web (a blank
  cell on the desktop).
- A route-typed menu entry (`@Menu String countColdRoom = "/count/cold-room"`) puts its route in
  the address bar instead of the field name (`/countColdRoom`), whatever group it sits in; the
  menu, the section index and the MCP route list name it by that route. The old field-name address
  keeps working as an alias, so existing bookmarks and links still open the same screen. An entry
  left null still routes to the field under the app.
- **A listing row's trailing action columns are frozen to the end.** A `ColumnAction` /
  `ColumnActionGroup` field that comes after every data column of the row (a "Run" or "Edit"
  button, the usual place) is sent `frozenToEnd`, so on a row with many fields it stays at the
  grid's right edge instead of sitting past the horizontal scroll — the rule the editable grid's
  row-editor button already followed. An action column placed among the data columns stays where it
  was put.

### Fixed — listings keep their filter

- **A listing opened with a starred (default) saved view showed every row under the view's chip.**
  The filter bar applied the view a tick after opening, as a second search racing the unfiltered
  opening one, and whichever answer arrived last won. The listing (`mateu-table-crud`) now puts the
  view's conditions into its one opening search, which stands in for the OnLoad search; filters in
  the URL still win. Redwood already ran the two in sequence and dropped the first, so it is
  unchanged.
- **A bulk action (`@ListToolbarButton`) on a filtered listing lost the filter.** Its answer
  refreshed the listing in place and also pushed the listing's bare path, which dropped the query
  string holding the filters; the listing then searched again with an emptied state. An in-place
  refresh (bulk/row action, delete, Undo) no longer touches the address (the same fix as the delete
  case in #1256).
- **Python: a `GroupBy()` group on an enum field was named `Region.North`** instead of `North`,
  so no row matched its group. Group values now follow Java's `String.valueOf`: an enum is its
  member name (or its own `__str__`), `None` is `null`, a bool `true`/`false`.

### Fixed — validation and disabled fields

- `@NotBlank` is checked. The field showed as required, but no condition reached the browser and the
  server's check before an action ignored it, so `"   "` or no value at all went through. The browser
  and the server now refuse a blank value (empty after trimming) with "Cannot be empty", like
  `@NotEmpty`. The CRUD edit drawer's message for it is now translated too.
- `@Disabled("expr")` / `@DisabledUnless` disable every kind of field on Vaadin. Only the text field
  and the switch read the flag: a checkbox, a number, an integer, a slider, a star rating, a date,
  a time, a select, a combo box, a radio group, a list box, a multi-select, a money field, a colour,
  a link, a lookup, an image and a file upload stayed editable while the rule held.
- Docs: the validation page said any custom `@Constraint` is picked up automatically. Only the
  built-in constraints are read; the page now lists them and shows how to check your own rule.

### Fixed — zones

- **`@Zones` whose widths add up to 100% no longer overflow the page by the column gap.** A row
  like `@Zone(width = "62%")` + `@Zone(width = "38%")` was sent as the grid tracks `62% 38%`, so
  with the gap beside them the right column was clipped by ~16px and the page scrolled sideways.
  When every zone of a row is a percentage the tracks are now sent as `fr` (`62fr 38fr`): same
  ratio, sharing what the gap leaves. Rows with a length or a leftover column are unchanged, and
  they still stack below 40rem. Same rule in the .NET and Python ports (conformance case `zones`).
- Docs: component communication no longer says a `UICommand` has to be wrapped in a `List` — one
  returned on its own is sent as a command.

### Fixed — Python long tasks

- **A Python `@button` / `@toolbar` / `@action` declared `-> LongTaskRun` now streams** — it is
  advertised with `sse`, as .NET does for a `LongTaskRun` return type and Java for a `Flux`. Before,
  only a wizard's completion action was inferred: the client called `/sync`, the task ran to the
  end and nothing streamed. An unannotated method still needs `@action_options(sse=True)`, and an
  `@action_options` without `sse` does not switch the inferred streaming off (like .NET).

### Fixed — Figma kit

- An empty `#flags` marker row no longer leaves a 100 px gap under a component (a TextField in a
  Section's slot came out 202 px tall). The plugin's new command **Repair: collapse empty marker
  rows** fixes an existing library in place.

### Fixed — a toast survives the page load a server navigation causes

- **An action that answers a message AND navigates no longer loses the message** — e.g.
  `List.of(Message.success("Ticket created"), URI.create("/tickets"))` in Java, or
  `new object[] { Message.Success("…"), "/tickets" }` in C#. A server `NavigateTo` is a full page
  load by design in every backend (the target may be another mount of the origin, which the
  browser cannot tell apart from its own on a root mount), so the toast was drawn and thrown away
  with the page. The web client now keeps the messages that answer just showed in this tab's
  sessionStorage right before the load and the next page shows them once it booted
  (`infra/notify/messageCarryOver.ts`; text only — an action of the message belonged to the screen
  the load destroyed; stale after 30 s; a `#fragment` move carries nothing). Not ported to Redwood.

### Fixed — zones in the .NET and Python ports

- **A section with no zone on a zoned form is a full-width band again in .NET and Python.** On a
  form with `[Zone]`s / `@zones`, the ports put every section that named no zone into an extra
  trailing column (`62% 1fr 1fr`: Contact, Account and Customer side by side). Like Java, such a
  section is now a full-width band stacked in declaration order, and each run of zoned sections
  between the bands collapses into one row of columns. A form whose sections all have a zone
  answers exactly as before. New conformance case `zones-band`.

### Fixed — proxied catalogue sources

- **A `@RestOptions(source = "products")` field gets its options when only the catalogue says
  `proxy: true`** — whether a Java view advertises `__restfetch__` was decided from the field's
  own `proxy` flag, so a source proxied by its `sources.yaml` entry (or a
  `RestSourceCatalogSupplier`) was never advertised and the browser dropped the fetch ("no
  component on the page handles it"). The decision now reads the RESOLVED source, as the proxy leg
  does, for `@RestOptions`, `@RestListing`, `@RestData`, `@RestAction` and `RestSourceSupplier`
  declarations alike. The .NET and Python ports already did. Test
  `RestOptionsCatalogueProxySyncTest`.

### Fixed — translations and plain text

- An `AutoCrud` speaks the app's language: its title, the window title, the listing's column
  headers, its forms' labels and their enum options now go through the app's `Translator`, like a
  plain page's. The crud builds its views while it handles the route, which ran outside the
  translator context, so a `Translator` mapping `Name` → `Bezeichnung` was called and the crud
  still said "Name".
- A `Welcome` page's overridden `heroTitle()` / `heroSubtitle()` / `heroOverline()` (and its
  `@Panel` tile titles) go through the translator: `${i18n.home.title}` showed the key. Python's
  `Welcome` too.
- A class-level `@PlainText` covers `Amount` fields too: they rendered as an editable currency +
  number pair, while a field-level `@PlainText` showed them as formatted money.
- Python: with the app's own `Translator`, a text that IS a key of the YAML translation files is
  still looked up there (only `${i18n.…}` was) — the same as .NET.
- The listing pager's "N items" is in the UI's language on Vaadin (chromeTexts, six languages,
  singular for one), React Native (caption and buttons) and the IntelliJ plugin (caption), which
  were English too. Redwood already had it.

### Fixed — server-resolved micro frontends

- **A `MicroFrontend` with `resolve = SERVER` and no `consumedRoute` no longer loops in the
  browser.** The host asked the remote with a null consumed route, which a Mateu server reads as a
  FRESH load (`_empty`): a remote app answered its shell aimed at the route, and that shell, painted
  in the island, kept POSTing `…/_empty/_empty/…/route`. The host now asks with `""` — what the
  renderer sends for a `CLIENT` island — so the embedded answer is the page; no author has to set
  `consumedRoute("")`. Java, .NET and Python (the ports defaulted the island's consumed route to
  `_empty` on the wire, which looped the same way: it is now null, as in Java). .NET's
  `MicroFrontend` gained `ConsumedRoute` (Java and Python had it); the web renderer always gives the
  island a consumed route (`""` when none is declared).
- A refused CRUD write (`delete`/`save`/`create`… on a `@ReadOnly` or `@Not*` crud) now logs its
  one WARN, like every other refusal — the 403 was there, the log line was not.

### Fixed — test harness

- `Screen.route()` (`io.mateu:mateu-test`) keeps a CRUD's prefix after Save or Edit: a crud's
  record view pushes `/P-100` / `/P-003/edit` relative to the screen showing it, and the harness
  now composes it like the browser does (`mateu-ux`), giving `/products/P-100` and
  `/products/P-003/edit` instead of the bare push. Same rule in the .NET
  (`Mateu.AspNetCore.Testing`, `MateuScreen.Route`) and Python (`mateu_ui.testing`, `screen.route`)
  harnesses.

### Fixed — CRUD drawers and record pages

- Java: an `editInDrawer()` crud reached as a `@Menu` entry of an app shell saves the record the
  drawer edits. The save was sent with the app's route (`/rates`, consumed `""`) and the crud's own
  segment was read as the record id, so every save answered "This record no longer exists". In
  drawer mode the id comes from the drawer's state (AutoCrud and capability listings).
- Java: Edit on the record page of a `Crud<View, Editor, …>` whose view has no id field (a
  `CustomerCard`) opens that record's editor. It went to `/customers/null/edit` when the record had
  been opened from a row. The record page now carries the id of the record it shows in its state.
- .NET and Python: saving an existing record from an `EditInDrawer` / `@edit_in_drawer` drawer
  updates it. It used to store a copy under a new id. The refresh after the save runs on the
  listing with the listing's own filters. It used to send the drawer's values as filters, so the
  listing showed only matching rows or "Nothing here yet".
- .NET: Edit on the record page of an `IListing` + `INavigable` + `IEditable` listing opens the
  editor of the record its route names. It answered 403 "You are not allowed to do this".
- Web: two `CloseModal` commands in one answer close the two topmost overlays. After "Overwrite"
  in the optimistic-lock dialog over an edit drawer, the second one closed the fading dialog again
  and the drawer stayed open.
- Java: a crud that cannot delete shows no row selection boxes unless something uses the selection
  (a `@ListToolbarButton` or `@DragRows`).

### Fixed — routes and menus

- A query string no longer hands a pinned route to its `:param` neighbour: with `orders/pending`
  (fixedParams) and `orders/:id` in one mount, `/shop/orders/pending?status=archived` showed the
  `:id` screen with `id=pending?…` ("Not found: pending"). Route matching ignores the query and the
  fragment on every leg — Java `RouteTable.match` (the app shell typed its content with the wrong
  view model), the web/React Native bundle resolver, Redwood's port, IntelliJ's static bundle and
  the .NET/Python registries. Two cases in `conformance/client/route-params.json`.
- The tabs of a record master (`children:` routes) keep their address under a non-root mount: a
  tab of `customers/:customerId` under `basePath: /shop` went to
  `/shop/customers/7/customers/7/notes` (and the breadcrumb, read off that address, doubled too) —
  the shell looked for the consumed route above the mount instead of below it.
- A route file's `basePath` is checked against every mount the app serves: an app compiled with a
  framework annotation processor alone (the Spring Boot starter's one-processor setup) has no
  `ui-registrations` of its own, and its `@UI("/shop")` was reported at startup as "matches no @UI
  mount". The generated controllers and routed-class providers count now.
- One menu entry is selected: the most specific match (exact, else the longest prefix). On
  `/shop/orders/pending` «Open orders» (`/shop/orders`) no longer stays selected beside «Pending» —
  on the server (`selected` on the wire; a query no longer unselects the entry, and an entry spelled
  with the mount matches a mount-relative route) and in the Vaadin shell (the band marked the FIRST
  entry covering the route, so «Open orders» won).
- A deep link to a routes.yaml route under an app mount (`/shop/orders/pending`) opens inside the
  app — its menu and chrome — on WebFlux, Quarkus and Helidon too. Those adapters resolve mounts
  through pre-compiled route resolvers, which the shell lookup did not ask, so the route's view
  model rendered alone (MVC and Micronaut were right).

### Changed — examples

- The starters, guides and workshop examples point at 3.0.0.

### Docs

- The C# manual, the `mateu-dotnet` skill and the .NET READMEs install `Mateu.AspNetCore` without
  `--prerelease` now that 3.0.0 is released.

## [3.0-beta.65 – 3.0.0] — 2026-11-13 to 2026-11-15

### Added — message page

- **`MessagePage`, a page template for a page that stands on its own** — a confirmation, "check
  your email", an error, a signed-out page, a sign-in step: one card near the top of a full-bleed
  illustrated background, with no app chrome. `template: {type: MessagePage, background, image,
  width, footer}` on a `type: Form`: the form's title is the card's h1, its content the card's body
  (text, links, fields, buttons), its toolbar the card's actions, `footer` the small links at its
  foot. While it is on screen the app shell puts its header, menu and FABs away (Vaadin and
  Redwood). On Redwood the background is Redwood's own imagery (the welcome banner's tone and
  gallery illustration, from Oracle's CDN or its mirror) and the card Redwood's Neutral 10 surface;
  on Vaadin it is Mateu's own illustration, drawn in CSS. Java, .NET and Python, the browser
  expander, Vaadin, Redwood (composed — Spectra has no component for it), the Figma contract and the
  IntelliJ / VS Code "New › Mateu" page templates. Demo: `demo-museum` `visit-booked` and `sign-in`.
  Docs `ux-patterns/message-page.md`.

### Fixed — rc.2 web

- A non-root YAML mount keeps its address on Vaadin: a reload no longer lands in another app.
- The route-structure cache starts empty on a document reached by a plain navigation (a cookie
  sign-out + sign-in in the same tab painted the previous user's composed values).
- The visual editor never writes an empty `layout:` over a `layoutDelta:` page it could not
  hydrate, and editing an anchored node used elsewhere keeps the file's comments.
- Redwood: a response body that stalls past the ceiling is a timeout (retried for reads, reported);
  app header actions are sent once however often they are pressed; group rows of a date/amount
  column are not blank (the audit History dialog).
- A same-mount micro frontend under a public base path is recognised as the page's own mount.

### Security

- **A screen an agent wrote loads nothing by itself** (GA review 2, C2). On top of what the
  untrusted strip already took out (script, triggers, `restAction`), an agent-pushed or
  chat-rendered screen keeps an inline REST source (`rowsSource`, `optionsSource`, any `…Source`)
  only as its catalogue `ref`, fetched by GET, loses its own `restSources` catalogue, loads images
  only from this server or a `data:` url, and has every style that could fetch (`url(`,
  `image-set(`, a CSS escape…) blanked. Java, .NET, Python, libs/mateu and Redwood, pinned by
  `conformance/untrusted/cases.json`.
- **The visual editor's canvases take messages only from the editor's origin**, and the IntelliJ
  editor page keeps a nonce Content-Security-Policy instead of none (GA review 2, N-5, N-13).
- **Licence notices travel with every artifact.** Every jar carries `META-INF/LICENSE.txt` and
  `NOTICE`; the web renderer bundle (the `io.mateu:mateu-vaadin` jar, the `mateu-vaadin` npm package,
  the static sites) and the visual editor embedded in the IDE plugins carry `THIRD-PARTY-LICENSES.txt`
  — every bundled package with its version, licence and its own licence/notice files, generated from
  the production dependency tree (`scripts/third-party-notices.mjs`) and checked in CI; the npm
  package and the Python sdist/wheel carry the licence and the NOTICE too.

### Changed — behaviour (CRUD ids, all three backends)

- **Since 3.0-beta.65 a crud's plain `id` is technical: the store assigns it.** An `id` / `Id`
  without `EditableOnlyWhenCreating` (or `GeneratedValue`) has no input on the creation form and a
  create never takes it from the client. A store that keys records by `entity.id` without assigning
  one saved every new record under the same empty id. Now:
  - a create the store saved with the id still blank is **refused** with "The record was saved
    without an id. The store must assign the id of a new record, or the id field must be marked
    EditableOnlyWhenCreating so the user types it." (Java `AutoCrud`, .NET `Crud<T>`, Python
    `Crud[T]`) — upgrading apps whose store relied on the typed id: assign it in `save`, or mark the
    id `EditableOnlyWhenCreating`;
  - a create whose typed id names a stored record is refused ("A record with this id already
    exists…") after the edit-permission check, instead of replacing it;
  - a capability listing's save finds the record by the listing's key (a business code too) and a
    save of a record that is not stored is refused ("This record no longer exists…"), never run as a
    creation; in .NET a posted id no longer redirects a capability save, and a crud save at a route
    naming no stored record is refused instead of inserted.
  The Python and C# manuals and the AI skills now show stores that assign their ids.

### Changed — limits and inert buttons (since 3.0-beta.65)

- **A listing page holds at most `mateu.listing.max-page-size` rows (default 500).** A search or an
  export asking for more gets that many; a size of 0 or less means the maximum; a negative page is
  page 0; a sort or a filter by a field the caller may not read is dropped (Java; the ports cap the
  size the same way).
- **Idempotency keys are shared out per caller.** One caller holds at most
  `mateu.idempotency.max-entries-per-caller` (default 100) of the remembered answers
  (`mateu.idempotency.max-entries`, default 2000, in all); beyond that a NEW key is refused with
  "Too many pending requests". A key sent again with a different request body is refused
  ("Idempotency key reused") instead of answering the first request's result. The handling runs
  detached: a client that leaves neither stops the action nor frees its key.
- **An upload ticket sends a bounded number of files**: 10 for a single-file field (a replaced file
  counts), `mateu.uploads.max-files-per-ticket` (default 100) for a multiple one; beyond that the
  upload endpoint answers 429 "Too many uploads". The count is a bound on one ticket, not a storage
  quota: a quota belongs to the app's `FileStorage`.
- **A YAML `Button` with no `actionId` and no `actionable` is inert** (.NET, Python, the browser
  expander and Java alike): it dispatches nothing, where it used to send an id made from its label
  that no handler claimed. The Java fluent `Button` keeps its label→id convention.

### Fixed — npm publishing

- **`mateu-vaadin` was never published at a 3.0 version.** The release workflow built and packed it
  at every release since 3.0-beta.58 but skipped the publish for lack of an `NPM_TOKEN` secret,
  behind a notice: the registry still ends at `0.0.15`. The publish job now also takes npm trusted
  publishing (repository variable `NPM_TRUSTED_PUBLISHING=true`, preferred), says a skipped publish
  as a warning, and checks that the version is on npm after publishing. The docs no longer promise
  the npm package until a 3.0 version is there (`embedded-ui.md`). The client library `mateu`
  (libs/mateu) is not an npm package: it is bundled inside `mateu-vaadin`.

### Fixed — Figma

- **A text that looks like a number, a time or a date is written quoted** (`1.`, `+.inf`, `0b101`,
  `12:30`, `2026-11-13`): Java read `1.` as `1.0` and failed the page on `+.inf`, Python read `12:30`
  as 750. Slugs keep the combining marks of Thai, Devanagari… and a long frame name is cut (it
  crashed the CLI). Mateu Publish offers — never applies — the original's site to a duplicated or
  renamed file, and its chunked settings are written atomically.

### Fixed — React Native

- **The overlay fallback's "Close" speaks the UI's language** (`renderFailure.ts` gained `close` in
  the six chrome languages; the drawer/dialog that failed to draw said "Reintentar" beside "Close").

### Upgrade note — Android APK from the GitHub releases

- **An APK installed from the GitHub releases page before 3.0-beta.65 must be reinstalled once
  from the releases page.** Those binaries listen on the `production` update channel, so after an
  over-the-air update their "Update Mateu" opens Google Play instead of the releases page; no update
  can reach them to change that. An APK from 3.0-beta.65 on (and every store install) is not
  affected.

### Security — Python and .NET ports

- **Python**: the locks of a view model bound in `routes.yaml` (or by a definition declaring
  `viewModel:`) now apply whichever way the request names it — omitting `serverSideType` at the
  class's own `@ui` route skipped them; `EyesOnly` holds inside nested objects and row lists (crud
  rows, grid fields in the state); saving a list field keeps the values its rows' protected
  fields hold.

### Changed — releases

- **Only the newest release of its line reaches users as an update.** A backport (`v3.0.2` published
  after `v3.1.0`), a re-run of an older release or a pre-release of a later line still publishes its
  packages, but sends no over-the-air phone update, publishes no IDE plugins or desktop app, does not
  repin the examples and goes to npm under `release-<major>.<minor>`, never `latest`
  (`scripts/release-line.mjs`).
- **GitHub's "Latest" moves only once a release's installers are attached** (desktop app, update
  feed, APK, `SHA256SUMS`), and only for the newest final of its line: installed desktop apps and the
  download links follow `releases/latest`. Releases are created with `--latest=false`
  (CONTRIBUTING.md › Releases).
- **PyPI, NuGet and npm publish after Maven Central**, so a port never gets a version number Java
  does not have. The NuGet symbol packages (`.snupkg`) are pushed, and the `.nupkg` files as built
  are attached to the release — nuget.org signs inside the package, so its copy is not the one the
  provenance attestation covers ([Verify what you download](https://mateu.io/reference/verify-downloads/#nuget-mateu)).
- **The Vaadin renderer published to Maven Central is the committed bundle the release's browser
  tests ran against**, not a fresh build. The Maven archetype's integration test runs on every pull
  request (it ran only after publishing). The docs print the newest stable release of the starters'
  major, not Maven Central's last-deployed `<release>`.
- **The Android APK on the GitHub releases keeps updating from there after an over-the-air update**
  (it has its own update channel, `github`); "Update Mateu" sent it to Google Play.

### Fixed — Micronaut app with its UI only in a UI module

- **A Micronaut app whose `@UI` classes live only in a separate UI module serves them.** The
  controllers of an indexed mount (`META-INF/mateu/ui-registrations` read from the processor path)
  were generated in javac's LAST round, which no processor sees, so Micronaut's bean-definition
  processor never registered them and the app answered 404 on `/` (an `@UI`/`@App` class in the app
  module itself hid it: that path generates in the first round). They are now generated the first
  time the companion processor runs, and never twice when the plain processor already did
  (an `@App`-only source used to generate every indexed mount a second time). Pinned by
  `UiModuleOnlyAppTest` (Micronaut: a real two-step build in a forked javac, then the page is
  served) and `IndexedMountsCompileTest`.

### Fixed — .NET and Python on the Redwood renderer

- **C# and Python screens render on Redwood.** The shell and menu drew, the content stayed blank:
  the ports answered a request with no initiator (every page load) at the target `"ux_main"`, where
  Java echoes the empty initiator, and Redwood treated `"ux_main"` as an island nobody paints. The
  ports now echo the initiator like Java (a `"ux_main"` placeholder of a command built in code
  follows it at the end of every answer), Redwood reads `"ux_main"` as the page (so apps on the
  already-published ports work with the new renderer), and the conformance corpus pins the target
  in the three runners so it cannot drift again.

### Fixed — web renderer

- **The route-structure cache is kept per app and per build.** Its entries were keyed by route, so
  when another Mateu app had been served on the same origin before (`localhost:8095` used by one app,
  then by the next), the new app painted the old one's screens as the prediction of its own. Their
  OnLoad triggers and nested route loads named the old app's view types, the server refused them, and
  every page the old app had visited showed "You are not allowed to do this" (403) until the browser
  storage was cleared. The served page now carries `<meta name="mateu-app">`, an opaque fingerprint of
  the `@UI` class, the mount and the Mateu version (Java adapters and YAML mounts). The cache is wiped
  when a page of another app loads, and a backend's entries are dropped when a response comes from
  another build than the one they were written under (`X-Mateu-Build`).
- **A request a cached screen made recovers from a 403/404 on its own.** It drops the cache for that
  backend, then waits for the server's answer for the route. If that answer keeps the structure, the
  request is sent once more and only a second failure is reported. If it replaces the structure, the
  request ends as cancelled, with no toast. The seeded screen's own route load is sent again at once,
  without the cached structure's ETag.

### Fixed — federated shells

- **A reloaded or pasted link to a remote screen renders when users sign in with a cookie.** To
  resolve a deep link the shell asks its remotes for their menus, and it forwarded only the
  `Authorization` header: a system signed in with a session or single-sign-on cookie (no header)
  got 401 from every remote, none claimed the route and the page said "Page not found", while the
  same screen opened fine from the menu. A RELATIVE remote (`new RemoteMenu("/_catalog")`, behind
  the shell's own front door) now also receives the request's `Cookie` — the browser sends it there
  itself; an absolute remote (another host) still gets `Authorization` only. The descriptor cache
  is keyed by both.
- **One section of the menu band is marked at a time.** Two remotes holding the same route (two
  apps of one service, each with its own «Concerts» at `/concerts`) were both active, so the band
  underlined both. The active entry, the active section, the breadcrumb trail and a crumb's target
  are now told apart by where the screen came from (the remote's base url); when that cannot tell
  (a fresh load, back/forward), the first one declared is — the one the server mounts.

## [3.0-beta.64] — 2026-11-13

The offline send queue's known issues announced in beta.62 and beta.63 are fixed here, together with
a security fix in YAML partials.

### Security

- **YAML partials keep their root and its access keys** (#1184). A partial file whose root was a
  typed component with a `content:` list was replaced by its children, so its `eyesOnly` /
  `readOnlyUnless` / `disabledUnless` were dropped and the content reached every caller. Fixed in Java,
  Python and .NET; the access keys of partial documents and of the partial reference are honoured too.
- **Idempotency keys use the caller's real identity** (#1180). The scope is the complete identity
  authorization uses (name, roles, groups, scopes, permissions) plus the view, the action and the key,
  and the key is claimed only when the action is about to run, after every access check — the same in
  the three backends, so a refused request is never answered from memory.

### Fixed — offline send queue (mobile)

- **One queue per signed-in person** (#1179): suspended on sign-out, back only for its owner (renewed
  tokens included; opaque tokens resolve their owner through OIDC `userinfo`).
- **An interrupted write cannot corrupt it** (#1179): generational writes with a checksum; a damaged
  queue is shown with "Discard them", never presented as empty.
- **An action still running is never evicted and run twice** (#1180): in-flight runs and finished
  answers are kept apart, with an explicit "Too many pending requests" refusal when the in-flight
  space is full.

### Changed — mobile app

- **Remote push only in your own app** (#1178): the Mateu hub app never asks for a push token. Push
  needs a `fixed` build with your own FCM/APNs credentials
  ([Push notifications › Your own app](https://mateu.io/deploy/push-notifications/)).

### Added — mobile app

- **Loading feedback** (#1181): a thin bar under the top bar while the app waits for the server
  (after 500 ms; announced to screen readers); images show a placeholder while loading and a "could
  not be loaded" mark when they fail.

### Fixed

- **Hybrid static bundles** (#1182): streamed (`sse`) actions reach the server behind the bundle.
- **Visual editor and VS Code YAML parsing** (#1183): recursive aliases are refused with a controlled
  error instead of overflowing the stack, and `<<` merge keys apply like the backend's (an explicit
  key wins, the earlier base wins).
- Release: `npm-build` no longer fails on a `tar | grep -q` pipe (#1177); an intermittent .NET
  micro-frontend deadline test is fixed (#1185).

## [3.0-beta.57 – 3.0-beta.63] — 2026-11-10 to 2026-11-13

Seven releases in four days, listed together. beta.57 (2026-11-10) and beta.58 (2026-11-11) reached
the registries; beta.59 to beta.62 did not — beta.59 and beta.60 were refused at startup (a called
workflow asked for a permission its caller did not grant, #1173, now guarded by a test), beta.61 and
beta.62 stopped on intermittent tests (#1174, #1175) — and beta.63 (2026-11-13) published all of it.
beta.62 and beta.63 announced a known issue: the offline send queue was not safe in UIs with sign-in;
beta.64 fixed it.

### Added

- **Split buttons.** A `ButtonGroup` with a `primary` is a split button: the primary action runs
  from the button itself and an adjacent ▾ ("More actions") opens the other buttons — fluent
  `ButtonGroup.split(primary, more…)` / `ButtonGroup.of(label, buttons…)` / `builder().primary(…)`,
  declared `@Toolbar(group = "save", groupPrimary = true)` (also on `@Button`), YAML
  `type: ButtonGroup` with `primary:`. On the wire it is the primary `Button` with `split: true` and
  the rest as `children`. Drawn by Vaadin (one `vaadin-menu-bar`), Redwood (`oj-button` + an
  icon-only `oj-menu-button`; the Spectra header lists the primary first), React Native (Paper
  button + menu) and the desktop (`JButton` + a ▾ with a popup menu). .NET `Button.Group`/
  `Button.Split` + `[Toolbar(Group, GroupPrimary)]` and Python `Button.group`/`Button.split` +
  `@toolbar(group=, group_primary=)` emit the same wire, and both now read a YAML `ButtonGroup`
  (conformance case `button-groups`). The Explorer's Button entry shows both shapes in YAML, in
  Java and declared. Docs: [ButtonGroup & split buttons](https://mateu.io/java-ui-definition/components/button-group/).

- **Sign-in providers (server side).** A UI declares the ways to sign in —
  `mateu.auth.providers=keycloak,github` with `mateu.auth.providers.<id>.type|label|icon|issuer|
  client-id|scopes|audience|url|platforms|continue-param|tenant`, `mateu.auth.login-on-start`,
  `mateu.auth.logout-url` (env `MATEU_AUTH_*`), or in code a `SignInProvidersSupplier` bean (Java,
  `io.mateu.uidl.security.SignInProvider`), `MateuOptions.SignIn` (.NET), `add_mateu(sign_in=[…])`
  (Python). Well-known ids fill themselves in (`google`, `microsoft` + `tenant`, `entra`, `github`,
  `apple`, `facebook`, `x`, `linkedin`, `gitlab` → `/oauth2/authorization/<id>`; `keycloak`, `okta`,
  `auth0`, `cognito`, `zitadel`, `authentik` with your issuer). The mobile manifest's `auth` gains
  `providers`, `loginOnStart` and `logoutUrl` (its `type`/`issuer`/`clientId`/`scopes` stay, = the
  first oidc provider offered on mobile, for the published phone app), and every served page — every
  Java adapter, YAML mounts, the Redwood page, .NET and Python — carries the web providers in
  `<meta name="mateu-auth">`. `@MobileApp(oidcIssuer…)` / `mateu.mobile.oidc.*` keep working as the
  native-only provider `default`. An unusable provider is skipped with a WARN at startup. Pinned
  byte for byte by `conformance/client/sign-in.json` in the three backends and by
  `AdapterParityITFoundation.offersTheSignInProviders` on the five adapters. Guide:
  [Sign-in providers](https://mateu.io/deploy/sign-in/). Mateu still validates nothing: the host
  framework does.

### Fixed — UI modules built against an earlier beta (issue #1167)

- **A UI module compiled against 3.0-beta.52–57 runs on this release again.** The controllers the
  annotation processors generate are compiled into the module's jar and call
  `IndexPage.Spec`'s constructor; beta.58 dropped the shapes carrying `IndexPage.Keycloak`, so
  EventConductor's console (2.37.0/2.38.1) failed at startup with `NoSuchMethodError`. Both shapes
  and the `Keycloak` record are back, deprecated (the Keycloak settings are ignored with one WARN:
  declare the sign-in with `mateu.auth.providers`). Verified by starting `demo-eventconductor` with
  the published EventConductor 2.37.0. To keep it from happening again, the API guard (japicmp) now
  also covers every class the generated controllers call — `IndexPage`, `Pwa`, `MobileManifest`,
  `SpaFallback`, `ForwardedPrefix`, `YamlMounts`, `MateuService`… in core, and the request/SSE/CORS
  classes of the five adapters.
- **A `URI` inside a returned list navigates.** `return List.of(Message.success("Saved"),
  URI.create("/x"))` showed the message and dropped the navigation; it now navigates, as a `URI`
  returned alone does. .NET gains the same (`System.Uri`, alone or in a list); Python already
  navigated to a route string in a list.
- **`Navigable.view(id)` may return a `URI`** (or `URL`): the row then opens that address — an
  editable page declared in `routes.yaml`, another app — instead of failing in
  `FormViewSerializer`.
### Accessibility

- **The gaps of the WCAG 2.2 conformance report, fixed** (`quality/accessibility-conformance.md`
  updated to match):
  - 1.1.1 — charts are named images with a text alternative (a hidden data table on `Chart`, a
    summary on `TrendChart`; a hidden text next to Redwood's `oj-chart`).
  - 1.3.5 — `@Autocomplete("given-name")` (.NET `[Autocomplete]`, Python `Autocomplete()`, YAML /
    fluent `FormField.autocomplete`) travels as `FormFieldDto.autocomplete`; an editable email field
    infers `email`. Vaadin, Redwood and React Native emit it.
  - 2.2.1 — toasts stop their clock while hovered, focused or the page is hidden; a toast with Undo or
    Retry stays at least 10 s (React Native: until dismissed while a screen reader is on).
  - 3.2.2 — the `@AppContext` picker says beforehand that a change reloads the app and announces it.
  - 2.1.1 / 2.5.7 — `PlanningBoard` blocks move and resize with the keyboard and with a tool row;
    a `DropZone` offers "Move the selected rows here" for a `@DragRows` listing's selection (web).
  - 2.4.11 — a keyboard-focused control is scrolled clear of the pinned header, sticky sections and
    floating buttons (web).
  - 2.1.4 — one-key shortcuts (`?`, bare-letter shortcuts) can be switched off from the shortcuts
    list; Ctrl+/ always opens it.
  - 2.2.2 — an autoplaying `Carousel` has a pause/play button and starts stopped under reduced motion.
  - The axe gate (`accessibility.spec.ts`, `a11y-audit.mjs`) now includes `wcag22aa`.
### Added

- **Offline forms on the phone (experimental).** An action declared `@Action(offline = QUEUE)`
  (fluent `Action.offline`, YAML `offline: QUEUE`, C# `[ActionOptions(Offline = OfflinePolicy.Queue)]`,
  Python `@action_options(offline=OfflinePolicy.QUEUE)`) travels as `ActionDto.offline: "queue"`; when
  it fails offline or by timeout, the Mateu app keeps it in a per-UI send queue (keychain/keystore,
  never tokens), shows it as pending (screen strip + hub list badge, view/cancel/retry) and sends it
  in order, one at a time, when the connection is back, stopping at a refusal. Every attempt carries
  an `Idempotency-Key`, and the Java, .NET and Python servers run a keyed request once per caller,
  action and key (a repeat gets the first answer; failures are forgotten; in memory, 2000 entries /
  24 h). Docs: `native/offline-forms`. (As released in beta.63 it was not safe in UIs with sign-in
  — the queue was not tied to its user and the key's scope was not the authorised identity; fixed in
  beta.64.)
- **Observability: an OpenTelemetry span and metrics per Mateu request, and an audit hook.** Every
  sync/sse request is a span (`mateu <action> <route template>`: route, template, action, view,
  outcome, correlation id) with child spans for proxied REST calls and server-resolved micro
  frontends, plus the `mateu.request.duration` histogram and `mateu.request.errors` counter — kept
  low-cardinality (route templates, refused/not-found requests under `_other`, a series cap). Java
  uses the OpenTelemetry API as an OPTIONAL dependency detected at runtime (no SDK, no exporter; a
  no-op without it; `mateu.telemetry.enabled=false` switches it off), .NET an `ActivitySource` /
  `Meter` named `Mateu`, Python an optional `opentelemetry-api` import (`mateu-ui[otel]`). The audit
  hook (`ActionAuditListener` / `IActionAuditListener` / `add_mateu(audit_listeners=…)`,
  `@Experimental`) hears who did what, on which records, when and how it ended — never field values;
  a failing listener is logged once and never fails the request. Guide: `deploy/observability`.
- **A gallery of templates to start a new project from.** The project generator (IntelliJ **New
  Project › Mateu**, VS Code **Mateu: New Project…**, the `mateu-archetype` and
  `scripts/new-project.mjs`) now asks for a template: *Back office: Product CRUD* (the default),
  *Dashboard + listings* (KPIs and charts, an Orders listing), *Wizard-driven intake* (a branching
  wizard with a review step and a listing of what was submitted), *Operations: board + calendar* (a
  kanban board moved on the server and a calendar page) and *Home only* for code; *Home + Product
  listing* and *Star Wars over a public REST API* for the YAML flavours. Each is an overlay of
  `starters/generator` over the starters, offered on every Java runtime; the archetype takes
  `-Dtemplate=` (`-Dsample=` keeps working).

### Security

- **Build provenance for everything a release distributes.** A new `provenance` job in the release
  workflow signs a SLSA provenance attestation (Sigstore, `actions/attest-build-provenance`) for the
  jars sent to Maven Central, the PyPI sdist and wheel, the `.nupkg` files, the IntelliJ and VS Code
  plugin packages and every GitHub release asset (desktop installers, APK, Redwood embedded
  component, SBOMs), and attaches a `SHA256SUMS` to the release: `gh attestation verify <file> --repo
  miguelperezcolom/mateu`. It only downloads and attests; it is the one job with
  `attestations: write`, and `id-token: write` stays in it and the PyPI/NuGet publish jobs
  (`scripts/release-gates.test.mjs` pins both). PyPI trusted publishing uploads PEP 740 attestations
  explicitly. A Developer ID macOS build now fails the release when its signature, hardened runtime,
  stapled notarization ticket or Gatekeeper assessment does not check out, and notarization also
  requires `MACOS_NOTARY_TEAM_ID`. New page
  [Verify what you download](https://mateu.io/reference/verify-downloads/).

- **A route seed of a YAML field hidden from the caller no longer travels to them.** The `state:` /
  `defaultParams:` / `fixedParams:` seeds of a definition-only page were applied after the access
  keys, so the value of an `eyesOnly:` / `access:` field reached a caller who may not see it. Fixed in
  Java, .NET and Python, for fields of the page and of the business components it draws (conformance
  case `yaml-eyes-only` now seeds the hidden field).
- **The web clients keep the Bearer token in a cookie by default** (Vaadin/libs `authToken.ts`,
  Redwood `poc/authStore.mjs`): `__mateu_auth_token=<token>; Path=<the mount>; SameSite=Strict`,
  `Secure` on https, no `Domain`, `Max-Age` from the token's expiry (else a session cookie) — it was
  `localStorage`. Requests still send `Authorization: Bearer`; servers read the header, never the
  cookie. Cookies disabled, a write that does not read back or a token over ~3800 bytes fall back
  to `sessionStorage` (then memory); reads look in the cookie, the configured storage,
  `sessionStorage`, `localStorage`; writing or clearing removes every other copy.
  `<meta name="mateu-auth-token-storage">` / `configureAuthToken({ storage, cookiePath })` accept
  `cookie | localStorage | sessionStorage | memory` (now on Redwood too). The built-in sign-in's
  refresh and id tokens never go into the cookie: `sessionStorage` (`__mateu_auth_session_secrets`)
  by default, the non-secret part of the record in `localStorage`. A script-written cookie cannot be
  HttpOnly; the docs now show how to let the framework keep an HttpOnly session instead
  ([deploy/sign-in.md](https://mateu.io/deploy/sign-in/#httponly-cookie-let-the-server-keep-the-session)).

### Added — sign-in providers on the web

- **The web renderers sign the user in themselves when the UI declares sign-in providers**
  (`<meta name="mateu-auth">`, see [Sign-in providers](https://mateu.io/deploy/sign-in/)). One
  provider is followed straight away, several are offered in an accessible chooser ("Continue with
  …", English/Spanish, no brand artwork). OIDC providers run Authorization Code + PKCE (S256) with
  state and nonce, come back to the route the user was on, refresh before expiry and on a 401;
  redirect providers go to the framework's login URL with `continue=`. A 401 nobody else handles is
  refreshed and retried, else the user signs in again; an `onSessionExpired` handler, a claimed
  `mateu-session-expired` event or `configureAuthToken({ provider })` still take precedence.
  "Sign out" appears in the header (and `signOut()` from `mateu`): end_session at the IdP or the
  framework's `logoutUrl`. Vaadin (libs/mateu `infra/auth`) and Redwood (`poc/signIn.mjs`) are held
  to the new client corpus `conformance/client/sign-in-flow.json`; browser probe
  `e2e/sign-in-probe.mjs` (mock IdP).

### Added — sign-in providers in the native apps

- **The phone and desktop apps offer every sign-in provider a UI declares** (`auth.providers`): the
  `oidc` ones for their platform, straight to the one there is, or a chooser ("Continue with …", the
  provider used last first) when there are several. A `redirect` provider is not offered by a native
  app (its login ends in a browser cookie, not a token). A manifest with only the single `auth.issuer`
  / `clientId` keys is provider `default`, as before. One signed-in provider per UI; sign-out uses the
  provider that signed in. Corpus `conformance/client/sign-in-flow-native.json`, run by both apps.
- **The desktop app signs in without a device grant**: when the provider's discovery has no
  `device_authorization_endpoint` (Google, Apple, most social providers), it uses Authorization Code +
  PKCE with a loopback redirect (`http://127.0.0.1:<port>/callback`, RFC 8252). It also signs in when a
  UI opens (the manifest's `loginOnStart`), not only on the first 401, and its settings gained an OIDC
  `audience`.

### Added

- **Remote push to phones (experimental).** With `@App(osNotifications = true)` and a sender, an
  `inbox` message to a signed-in user also reaches their phone while the Mateu app is suspended or
  closed. The phone registers its Expo push token through the reserved app-level action
  `_push-register`, and removes it with `_push-unregister` on sign-out or when notifications are
  turned off. A tapped push opens its UI at its route, and a push that arrives
  while the app is in front is not shown twice. Delivery is behind interfaces: `PushSender` and
  `PushTokenStore` (in memory by default, lost on restart, with a WARN), plus
  `PushNotifications.send(user, …)` for your own entries. Mateu's optional Expo sender is turned on
  with `mateu.push.expo.enabled=true` (batches of 100; `DeviceNotRegistered` unregisters the token).
  The wire adds `AppDto.pushNotifications`. The same API exists in .NET (`IPushSender`,
  `IPushTokenStore`, `MateuOptions.ExpoPush`) and Python (`add_mateu(push_sender=…, expo_push=True)`).
  Push reaches your OWN phone app only — a `fixed` build with your FCM `google-services.json`
  (`GOOGLE_SERVICES_JSON`) and an APNs key (`MATEU_IOS_PUSH=true`); since beta.64 (#1178) the Mateu
  hub app never registers a push token. The "Push notifications to phones" deploy guide has the steps.

### Added

- **A test harness to test your UIs without a browser** (experimental): open a route, read the
  fields, buttons, listing rows, messages and commands, type, press, search, open or select rows,
  follow the menu and navigation, as a user with roles for the access rules — in milliseconds, with no
  server. Java: the new `io.mateu:mateu-test` (in `mateu-bom`; `MateuTest.builder().scan(pkg)` /
  `.ui(…)` / `.bean(…)` / `.specs(dir)`, no Spring needed); C#: `Mateu.AspNetCore.Testing.MateuTest`;
  Python: `mateu_ui.testing.MateuTest`. The Spring MVC starter (and the projects generated from it)
  ships a `ProductsUiTest`. Guide: [Testing your UIs](https://mateu.io/quality/testing-your-uis/).

- **Mateu's own words in French, German, Portuguese and Italian.** Everything Mateu draws by itself —
  buttons, the filter bar, pagination, dialogs, errors, the connectivity banner, accessible labels,
  task ETAs, the version notice — now speaks fr, de, pt and it besides English and Spanish: the web
  client, Redwood, the React Native app, the IntelliJ plugin and Java's built-in labels (a crud's
  *New* / *Save* / *Cancel*…, the not-found page). The language is the tag's primary subtag (`pt-BR` and
  `pt-PT` → Portuguese, written the Brazilian way; `de-AT` → German), English for any other. Every
  catalogue has a completeness test (keys and placeholders); the ETA corpus covers the six languages.
  Right-to-left languages are not supported — what it would take is documented in the i18n guide.

- **Record presence — "Ana is editing this record"** (`@Experimental`). `@App(presence = true)`
  (YAML `presence: true`, .NET `[App(Presence = true)]`, Python `@app(presence=True)`): on a record
  page each signed-in user sees who else has the same record open and who is EDITING it (unsaved
  changes), on a warning tone, so two people do not overwrite each other. A record is its route plus
  the view class; anonymous callers take no part; a closed tab disappears within 30 s. It rides the
  app event stream (one per browser) and the app-level `_presence` action; kept in memory per
  process unless the app registers a `PresenceStore` (`IPresenceStore`, `add_mateu(presence_store=…)`).
  Rendered by Vaadin, React Native and the IntelliJ plugin. Docs: `ux-patterns/record-presence`.

- **An app can run under a path prefix.** A servlet context path (`server.servlet.context-path`,
  `spring.webflux.base-path`, `quarkus.http.root-path`, `micronaut.server.context-path`; ASP.NET
  `UsePathBase`; an ASGI `root_path`) or a reverse proxy that serves the app at `/crm/` and strips the
  prefix (`mateu.public-base-path=/crm`, or `mateu.trust-forwarded-prefix=true` to read the proxy's
  `X-Forwarded-Prefix`) used to give a blank screen: the page loaded `/assets/…` from the root of
  the host. The served page is now written for the public path — assets, `<mateu-ui baseUrl>`, the
  installable app's links and scope — and the Vaadin and Redwood renderers put the root-relative
  paths the server names (a `NavigateTo`, a sibling mount, a REST source of the app) under it. Java
  (all five adapters), .NET and Python. The Vaadin bundle's lazy chunks now preload relative to
  their importer. Guide: [Serving the app under a path prefix](https://mateu.io/deploy/under-a-path-prefix/).

- **Large file uploads through a storage port (experimental).** Register a `FileStorage` (Java bean;
  .NET `IFileStorage` service; Python `FileStorage` via `add_mateu(file_storages=…)`) and every
  editable `@FileUpload` field uploads its file to `POST /mateu/v3/upload` — streamed into your
  store, or straight to a pre-signed target your store issues — with a progress bar, Cancel and
  several files (`List<String>` / `multiple`). Limits (`maxBytes`, `accept`) are enforced by the
  server; the field's value becomes a `mateu-file:<id>?name=…` reference (`StoredFile.parse`),
  never the bytes. Each field carries a signed, caller-bound ticket (`mateu.uploads.secret` /
  `MATEU_UPLOADS_SECRET` — set it when you run several instances). Mateu ships no storage
  provider. Without one a field keeps the data-URI value and now refuses a file over `maxBytes`
  (10 MB when undeclared). Every Java adapter, .NET and Python; web, React Native and IntelliJ
  upload, Redwood shows stored references but still stores a data URI when a file is picked. Guide:
  *Large file uploads*; demo `demo-admin-panel` `/file-uploads-demo`.

### Changed

- **.NET packages target `net10.0` only.** .NET 8 left Microsoft support on 10 November 2026, so
  `net8.0` is gone from `Mateu.Uidl`, `Mateu.Dtos`, `Mateu.Core` and `Mateu.AspNetCore`; building
  from source needs the .NET 10 SDK.
- **The IDE plugins, the desktop app, the Android APK and the over-the-air phone update wait for the
  release's tests**, like Maven Central: `buid-and-publish.yml` calls their workflows after `e2e`, so
  a release whose tests fail ships none of them. Their build jobs run with a read-only token; only
  small upload jobs, which check nothing out and build nothing, can write to the release.
- **The desktop app's Windows setup can be signed in CI through SignPath** (`desktop.yml` job
  `sign-windows`): set the `SIGNPATH_ORGANIZATION_ID` variable and the `SIGNPATH_API_TOKEN` secret.
  Once configured, a failed signing stops the release and the Windows smoke test checks the setup's
  Authenticode; unconfigured, the setup ships unsigned as before. Setup in `native/desktop-app.md`.

### Fixed — Desktop app (IntelliJ, focused mode)

- **The side menu always opens what you click**: the whole row is the target (a click right of a
  short label selected the row and opened nothing), a quick click after another is no longer dropped
  as a double click, a pointer that moves a pixel no longer loses the click, and an entry whose tab
  was closed opens again (it refocused the closed, disposed view). The tab appears at once, showing
  "Loading…" until the server answers.
- **The status bar says when the app waits for a server**: IntelliJ's own background progress
  ("Mateu: waiting for the server"), shown when a wait lasts over 150 ms.
- **Collection Detail pages**: a row of the list opens the record beside it, in the same tab, and the
  list no longer filters itself by the selected record's fields (the artists list showed one artist).
- **Card listings** show each row's picture and are titled by their first text column; inside a page
  they grow with their cards instead of collapsing to a strip.
- Listings and foldouts stacked in a page grow with the rows and panels that arrive after it is
  drawn (tables cut after one row, a foldout's last line under its scroll bar); KPI figures and number
  fields show `18.000.000`, not `1.8E7`; timeline icons are IDE icons, not token text; the menu goes
  back to the left on every start.

### Added

- **`mateu-vaadin` is published on npm again**, by the release workflow, at each release's number
  spelled as SemVer (`v3.0-beta.N` → `3.0.0-beta.N`; a pre-release of a later line goes out under the
  `next` dist-tag). It is the same self-contained bundle every Mateu app serves at
  `/assets/mateu-vaadin.js`. The job runs after the tests and is skipped while the repository has no
  `NPM_TOKEN` secret.
- **React Native: an embedded app has its shell extras.** A `MicroFrontend` or island answering an
  `App` shows a compact bar above its content with its app-context selectors, up to two header
  actions (the rest in a "More" sheet) and its notification bell.
- **React Native: saved listing views and column choices survive a restart** (stored on the device
  per UI, route and listing), and the column chooser reorders columns.

### Fixed

- **A toolbar group (`@Toolbar(group = …)`, a `ButtonGroup` in a toolbar) works in the page header
  and the listing toolbar on the web.** It was drawn as one button labelled like the group that ran
  nothing; it is now the renderer's dropdown, and the header's «⋯» overflow lists its buttons. The
  desktop's native toolbar dropped a group altogether; it now lists its buttons.

- **Multi-value fields read `optionsSource`.** `multiSelect`, `listBox`, checkbox groups, tree selects,
  multi-select `combobox` and `choice` fields take their options from a REST source like a select does (by `ref`
  or inline, direct or proxied), on Vaadin, Redwood, React Native and IntelliJ; the picks are written back as
  the options' own values (numeric ids stay numbers). On IntelliJ a multi-select combobox with inline
  options is a checkbox group instead of a single pick.
- **IntelliJ and the desktop app draw SVG images** (`Image`, hero backgrounds, card and menu-card
  media, image fields), rasterised with the bundled JSVG library (MIT), instead of showing the alt
  text; avatars paint their `image` (any format) in the circle, not only the initials.
- **Desktop app branding on every platform:** the launchers start without IntelliJ IDEA's splash
  screen, and Help ▸ About names the app and its Mateu release. The Linux and Windows installers are
  built on CI only, so this is first verified by the next release's installers.

### Added — touch and desktop

- **React Native: drag rows onto a drop zone.** A long press lifts a `@DragRows` listing row — or the
  selection it is part of — and carries it to a `DropZone`; the zones of its type light up, the one
  under the finger fills in, and letting go sends the web's drop parameters (`_draggedIds`,
  `_dragType`). A long press let go without moving opens the **Move to…** picker, which stays as the
  screen reader's way.
- **React Native: `Workflow` and `FormEditor` are editable**, with the web editors' operations:
  settings, steps added / edited / deleted (deleting one clears what pointed at it), fields added /
  duplicated / moved / edited / deleted, each one's properties in a dialog; Export shares the JSON.
  `Bpmn` stays a read-only diagram, as on the web (whose renderer is a viewer).
- **React Native: hardware keyboard shortcuts in the web build** — `@Action(shortcut)`,
  `@Tab(shortcut)`, `@AppShortcut(key)` and an `ActionPanel`'s shortcut, a screen's key winning over
  the app's. iOS and Android give an Expo app no key events, so an attached keyboard does nothing
  there yet (known issue).
- **IntelliJ: `Workflow` and `FormEditor` are editable** (settings, a list of steps / fields with a
  properties form), and an `@AppContext` picker with more than seven options searches the server
  (`_appcontext-search-<field>`) instead of only its loaded options. Photo capture keeps the file
  picker: no pure-Java webcam library exists (known issue).
- **Every renderer writes an edited `Workflow` / `FormEditor` definition under the component's id**
  (the web element now names it as `fieldId` in its `value-changed`), and both components take an `id`
  in the three backends (`Workflow.builder().id("definition")`, .NET `{ Id = "definition" }`, Python
  `Workflow(id="definition")`): the view-model field of that name receives the edited JSON. Without
  an id they keep the filler `fieldId`.

### Removed

- `plugins-v*` releases no longer publish the plugins on their own.

### Fixed — Redwood (known issues)

- **A static remote that ships raw definitions loads.** A `RemoteMenu` naming a `specsOnly` static
  bundle's `manifest.json` is no longer shown disabled: its menu, screens and deep links are answered
  from the manifest, the definitions expanded in the browser by the same expander as Vaadin.
- **An island's `appState` is sent back.** What an island's (or the page's) answer put in `appState`,
  and a `MicroFrontend`'s declared `appState`, travel with every later action.
- **An island that is the page's content gets its `@Toc` index.**
- **Multi-value fields read `optionsSource`** (`multiSelect`, `listBox`, multi `combobox`) in the page
  form, the row editor and the listing filters.

### Fixed — Redwood (from the Explorer review)

- **Islands are their own surface.** An embedded island draws its own page header, toolbar, banners
  (close and timeout as declared), `@Button` row, tabs (keys and active tab no longer collide with the
  host's) and overlays; surfaces nested in surfaces load; a `MicroFrontend` answering a whole app or
  page is framed instead of replacing the shell. Its actions, typed values, `OnValueChange` /
  `@AutoSave` triggers, rules, shortcuts and catalogue flows go back to the island, not the host page.
- **`@OnRowSelected` works** (row click and the keyboard combination plus a digit).
- **Layout boxes in place**: `DashboardLayout` columns / `colSpan` / `rowSpan`, `ResponsiveGrid`
  tracks and areas inside cards, `BoardLayout` rows, side-by-side `SplitLayout` panes (draggable), a
  nested `Card` with all its slots, islands laid out in columns keep them (wizard rail, docked panel,
  overviews, `@Zones`), page width full / edge drop the inner gutters.
- **Forms**: labels aside, `@Compact` on islands, `@PlainText` as text (`@Multiline`, money
  formatted), `listBox`, `@Help` text, growing text areas, field `colspan`, integer fields without
  thousands separators, `${…}` in field labels.
- **Display**: `ProgressBar` draws again (`oj-c-progress-bar`), `ProgressSteps` with done marks and a
  vertical list, Checklist, Stat sparkline, MetricCard drill-in, OfferCard, Ledger totals, AddOnPicker
  running total, PaymentPicker sends the chosen method, ResourceGrid, TrendChart, Gantt /
  PlanningBoard heights and today marker, OrgChart full tree, BPMN labels, a virtualised `VirtualList`,
  `ContextMenu`, two calendars on one page no longer swap their events.
- **Listings**: fluent `Grid` columns as declared (formats, align, width, frozen, `actionId` links),
  listings inside examples drawn whole with their `gridLayout` (cards, list, master/detail, tree) and
  drops, a filter named `items` no longer hijacks every filter editor, totals-formatted rows,
  rows-required primary actions, a row click that opens is not a selection.
- **Text, navigation and shells**: Markdown and Code tabs are not interpolated, `\${…}` is literal,
  wrapped list items stay in the list, a declared `BreadcrumbsSupplier` trail is drawn, query
  parameters reach the server, distinct MENU_ON_LEFT / RAIL / TILES shells, `@App(chromeless)`,
  Ctrl+K / ⌘K palette, no Ask FAB inside a framed preview, a crud's Cancel label as declared.
- **Federation**: remote menu links keep the remote's prefix, fresh deep links and reloads of remote
  screens load from the remote, a static remote is no longer POSTed to, a remote that cannot be
  reached says so instead of "You're offline".

### Fixed — React Native (from the Explorer review)

- **Islands**: their toasts and errors show; they never set the window title; root-relative URLs
  (REST sources, micro frontend base urls, images, links) go to the backend; `MicroFrontend` chrome
  NONE / COMPACT / PAGE; an island keeps its state when its host re-renders.
- **Overlays**: a returned Dialog / ConfirmDialog / Drawer / Notification opens over the island, open
  overlays stay mounted, footers and headers run on the opener; drawers get subtitle, size, maximize,
  collapse handle, modeless and peer arrows; a crud drawer's Save / Save and next reach the crud.
- **Behaviour**: action parameters as the web sends them (calendar, org chart, checklist, timeline,
  file list, grid cells, `Element` events), `OnValueChange` triggers, live `${…}` re-interpolation
  (incl. `data` / `appState` / `appData`, literal `\${…}`), the dirty guard covers islands and menu
  navigation, focus moves to the first invalid field, `@Action(js)` never posted, app FABs.
- **Resilience**: `@Action(timeoutMillis)`, retries for reads and idempotent actions, no double
  submit, busy buttons, plain-language errors with Retry, an offline strip, a form skeleton on slow
  loads.
- **Display**: real Markdown (code blocks, tables, quotes, nested lists), stack layouts by their own
  attributes and style, cards with all their slots, button colours / sizes / icons, ~70 more wire
  icons, tabs and accordions, charts (radar, trend area, declared width), grids (group header row,
  formats, widths, tree rows), listing captions / master-detail / drop zones, Form header overline,
  badges, timestamp and KPIs, `@Toc` chips, `@Compact`, fields (help text, money, checkbox groups,
  list box, file upload, time and date-time pickers, markup preview, lookup labels).

### Fixed — Desktop (IntelliJ, from the Explorer review)

- **Layout**: content grows with what loads into it (it was clipped to its first height), wrapped
  HTML measured at its width, text areas keep four lines, a tab sheet is as tall as its selected tab;
  several plain islands on one page each search as themselves.
- **Plumbing**: root-relative REST sources, micro frontend urls and images resolve against the
  backend; links to another mount open that app, other origins the browser; an iframe app preview
  embeds the app; an embedded app shell shows its navigator and screens; `MicroFrontend` chrome; page
  header and footer components.
- **Page level**: page width, `@Compact`, `@Toc` index with Ctrl+Alt+N, labels aside, banner close
  and timeout, drawer subtitle / size / maximize / peer arrows / bottom dock.
- **Widgets**: charts by kind, card anatomy, badge looks, button colours / sizes / icons and live
  `${…}` labels, wire icons, grid formats / alignment / widths and tree rows, listing cards,
  responsive-grid tracks and areas, accordions and foldouts that fold, hero, timeline, BPMN; fields
  (file chooser, list box, checkbox groups, time / date-time pickers, markup preview, lookup labels,
  placeholders, `@Help`, whole numbers without `.0`).
- **Text**: Markdown code blocks, quotes and wrapped list items; Markdown is not interpolated;
  `\${…}` is literal; planning-board, date-picker and number texts follow the app's locale.
- The render probe gained a scrolling host, `settleMs` and `locale` options.

### Added — .NET and Python parity

- Page avatar / header / footer and their suppliers, `OverlineSupplier` / `TitlePlaceholderSupplier`,
  `@Tab(shortcut)`, reflected listing column options (`@Priority`, `@ColumnWidth`, `@Line`, column
  style, tooltip), `@Status(mappings)` / `@MappedValue`, `@GeneratedValue` (with a value generator) and
  `@EditableOnlyWhenCreating`, `@WizardLabels`, an island's `data`, app-level FABs and
  `@Fab(buttonStyle)`, `@OptionsLayout`, field and class styles and CSS classes, the `@Notice` field
  marker, class-level rules and validations (.NET `[FormValidation]`), Python's banner `closeable` /
  `timeout_seconds`, and the startup warning when the served renderer differs from `type: Project`.
- 20 new conformance cases pin them (Java, .NET and Python match exactly, empty allow-lists); the
  YAML loaders read `type: FormLayout`, FormField `placeholder` / `propertyRow`, typed route seeds.
- Java: `@Header` / `@Footer` / `@Avatar` fields are no longer drawn in the form body as well.

### Fixed — Java adapters

- New parity contracts run on all five adapters: dotted-id deep links (`/people/ana.perez`), the
  client-log rate limit, the renderer wire-major warning; Micronaut serves YAML mounts over HTTP in
  its parity suite; WebFlux revalidates fixed-name assets.
- Helidon: the client-log endpoint sees the Helidon security principal (per-user rate limit, user in
  the log lines).
- A listing's `@ColumnWidth("auto")` is an auto-width column again (it was sent as a CSS width of
  `auto`).

### Fixed — Deployment

- **A Mateu app works under a path prefix.** Under a servlet context path
  (`server.servlet.context-path`, `spring.webflux.base-path`) or behind a proxy that strips a prefix
  and sends `X-Forwarded-Prefix`, the served page loads its assets, calls its API and keeps the
  address bar under the prefix. Before, it loaded `/assets/…` from the host root: a blank page. The
  header is honoured only with `mateu.forwarded-prefix.trusted=true` (all five adapters, .NET
  `ForwardedPrefixTrusted`, Python `forwarded_prefix_trusted`). `<mateu-ui>` carries the prefix as
  `contextPath`. The installable app is not available under a prefix yet (see known issues).
- **Event streams pass through buffering proxies.** Every server-sent-event response sends
  `X-Accel-Buffering: no` and `Cache-Control: no-cache, no-transform`, on the five adapters and both
  ports. nginx's default buffering no longer holds a `LongTask`'s progress until the end.
- **Micronaut accepts an `application/*+json` body** on the sync, SSE and YAML-mount endpoints, and
  **Quarkus accepts `application/json ;charset=UTF-8`** (blanks before the `;`). Both answered 415.
  The five adapters are now held to the same JSON spellings by a parity test.
- **Helidon MP: an app that authenticates only in JAX-RS** (MicroProfile JWT, a
  `ContainerRequestFilter`) is seen by MCP and the YAML mounts too: a call bringing credentials is
  answered through Jersey. A streamed action answered by Jersey is sent event by event through an
  `SseEventSink` instead of a buffered `StreamingOutput`. The adapter now depends on
  `jersey-media-sse`.
- **`mateu.cors.paths`**: extra path patterns Mateu's CORS allow-list covers (`/elements/**`). A shell
  on another origin can load a remote screen's `Element` module with no CORS setup of its own.
- Micronaut logs one WARN at startup on JDK 21–23 with virtual threads (the carrier-pinning
  limitation), and the route index is built under a lock instead of a monitor.

### Documentation

- **Accessibility conformance report** ([quality/accessibility-conformance](https://mateu.io/quality/accessibility-conformance/)):
  WCAG 2.2 Level A and AA, criterion by criterion, for the Vaadin, Redwood, React Native and desktop
  renderers, in the structure of the ITI VPAT 2.5 (WCAG edition), with the evidence behind each
  claim and the known gaps (web charts without a text alternative, no `autocomplete` purposes,
  short-lived toasts, drag-only planning board and drop zones, focus hidden by pinned regions).

- The [feature parity matrix](https://mateu.io/reference/parity/) and
  [known issues](https://mateu.io/reference/known-issues/) follow the Explorer review: the ports'
  closed gaps, the remaining port idioms, and each renderer's new state (embedded chrome, labels
  aside, banner options, keyboard row selection, page level, drawers, phone adaptations).
- `demo/demo-explorer/README.md` explains how the Explorer was used to review Redwood, React Native
  and the desktop renderer.

## [3.0-beta.56] — 2026-11-10

### Security

- **`__restfetch__` honours `@EyesOnly` / `@DisabledUnless`** on the `@RestAction` method (and
  `@EyesOnly` on the `@RestOptions` field) it proxies, instead of calling the endpoint for anyone
  who could open the page.
- **The lookups of a hidden field are refused.** `search-<field>`, `code-<field>`,
  `codesearch-<field>` and wizard lookups answer 403 when the field's `@EyesOnly` is not satisfied.
- **`GET /mateu/v3/bundle` is off by default.** Turn it on with `mateu.bundle.endpoint.enabled=true`;
  off, it answers 404. Its bare `@CrossOrigin` on MVC and WebFlux is gone: cross-origin access is
  `mateu.cors.allowed-origins`, as everywhere else.
- **The built-in CSV export neutralises formulas** (`=`, `+`, `-`, `@`, tab, CR at the start of a
  value, plain numbers excepted) and quotes a lone `\r`.
- **A CRUD write is gated on what it will do.** A `save` that would insert needs create permission;
  a `create` naming a stored record needs edit permission.
- **A 3xx on a proxied REST call is a failed call**, not an empty success (redirects are not followed).
- **`mateu-bundle:server` escapes contract text** into the generated Java (string literals and
  Javadoc).

### Fixed

- Windows desktop installer: installs only into its per-user folder (no directory page, `/D=` ignored, a folder of someone else's files is refused), and the uninstaller removes only what it installed and then an empty folder.
- Windows desktop: `mateu://` is registered on the IDE's executable, not on a batch file, so a crafted link cannot reach `cmd.exe`. A session a link started asks you to reopen the app from its shortcut to apply an update.
- IntelliJ / desktop: an inline document is opened by the OS only for PDF, PNG, JPEG, GIF and plain text with a matching MIME type; anything else goes to the Save dialog.
- Desktop hub: islands and remote screens end with what rendered them, and a session's credentials stay with its UI, so a UI left behind can no longer send the next UI's token anywhere.
- React Native: stored OIDC tokens record their issuer and client, and are discarded with no network when a manifest names another provider.
- IntelliJ visual editor: the loopback server checks the `Host` header and only the editor's own browser can reach the backend or the project's images through it.
- Linux desktop `install.sh`: a failed upgrade no longer strands settings in a temp directory.
- IntelliJ / desktop: tasks of an anonymous session are no longer written to disk, and remembered tasks are scoped by identity.
- IntelliJ Live Run: the debugger listens on `127.0.0.1` only; a project path with spaces no longer breaks a run (the specs directory travels only in `MATEU_DEV_SPECS_DIR`); Gradle + Micronaut no longer fails to start on a debug-port clash (it runs without the debugger).
- IntelliJ New Project: picks the highest final release of the bundled pin's major, or that major's newest pre-release before its GA, instead of Maven's `<release>`.
- **Python: a class-level `@eyes_only` now also covers view models bound only through `routes.yaml`
  or a page's `viewModel:`.** Render, listing search, wizards and crud writes answer 403.
- **.NET / Python: a crud save no longer writes `[ReadOnly]` / `ReadOnly()` fields from the client.**
  They keep the stored value (the fresh instance's on a create), like Java.
- **.NET / Python: the crud write gate follows what a save will do.** No id on the route needs create
  permission and an id needs edit permission, whatever the action id says.
- **.NET / Python: `__preview__` refuses a definition whose aliases expand past 100,000 nodes** instead
  of building it.
- **.NET / Python: a route's `fixedParams` win on every proxied leg** — over action parameters (.NET)
  and each selected row of a bulk call; Python's definition-only pages now apply them.
- **Python: a definition-only page's proxied `forEachSelectedRow` action runs once per row.** It used
  to make one call without the rows and report success.
- **.NET: a YAML app shell's proxied sources answer (`_appsource`).** The bell, palette search and
  context pickers stayed empty.
- **.NET / Python: the proxied fetch does not follow redirects, and a 3xx is a failed call.** A host's
  own .NET `HttpClient` should set `AllowAutoRedirect = false` too.
- **.NET: a `MateuForbiddenException` thrown inside an action is a 403** instead of a generic error.
- **.NET: `[GroupAction]` methods honour `[DisabledUnless]` / `[EyesOnly]`.**
- **.NET: a malformed body on the SSE endpoint streams the error increment** instead of a raw 500.
- **Quarkus / Micronaut: a client that leaves a streamed action cancels the work**, and the stream
  no longer keeps every increment in memory until it ends.
- **A `LongTask` reached outside the SSE leg no longer runs unobserved and dies at the grace period.**
  An MCP tool call waits for it (`mateu.mcp.task-timeout-seconds`, default 120) and answers how it
  ended; a `/sync` call, which nothing can resume, cancels it at once.
- **Spring MVC: identity and request data survive the request**, so a `notifyWhenDone()` task whose
  tab was closed still reaches its user's inbox.
- **Agent push: a stalled browser no longer blocks every other session**: messages are written
  outside the registry's lock, in order per session.
- **Web: streamed actions carry the `@AppContext` values**: a LongTask, a header action or an inbox action ran with no selected hotel/company.
- **Web: a live-pushed inbox entry works like a listed one**: its actions, read, dismiss and detail reach the server.
- **Web: Retry in the task center works after leaving the screen that started the task**, and says so when it cannot start.
- **Web and Redwood: a stream broken under a running task looks for it again** (`_progress-tasks` + `_progress-resume`, for ~12 s) instead of showing it failed while the server still runs it.
- **Web and Redwood: leaving a screen before a LongTask's first event no longer cancels the work**; the first event decides whether the stream is a task.
- **Web: a streamed action re-authenticates on a 401** like a sync one, once.
- **Web: a reattached task whose resume stream fails ends failed** instead of running forever.
- **Web: declining the unsaved-changes prompt keeps a finished task and its result action.**
- **Web: the request-loop breaker aborts only the looping request**, never a Save next to it.
- **Web and Redwood: live updates and header values are per app**, and with a per-tab identity (a token in `sessionStorage`, memory or a provider; a Redwood host provider) each tab holds its own stream and shares nothing.
- **Redwood: a resumed task survives the first navigation after a reload**, and a task's Retry carries the app state.

### Changed

- **VS Code Live Run** opens the debugger on loopback only (it was every interface), starts a Spring
  Boot or Micronaut app from a path with spaces, and debugs Gradle + Micronaut through the `run` task.
- **The VS Code editor's loopback proxy answers only the editor's webview** and the Redwood app it
  frames, so a web page in the developer's browser cannot read the backend through it.
- **VS Code New Project pins the highest stable release** of the starters' major (before that major's
  GA, its newest pre-release), not whatever Maven Central published last.
- **The Maven archetype no longer deletes the target folder** when it rejects an option: it removes
  only what it wrote.
- **A pre-release of a later minor or major** (`v3.1-rc.1`) no longer ships over the air to production
  phones, repins the examples, or fails the plugin and desktop jobs: those jobs skip it. Every
  `v3.0-beta.N` / `v3.0-rc.N` keeps publishing as before.
- **Mateu Publish** deploys the current release's renderer, each file checked against a pinned SHA-256
  (`scripts/bump-example-version.sh` moves the pin), and a site title can hold `$&`.
- **The .NET starter targets `net10.0`.** The Mateu packages still target `net8.0` and `net10.0`.
- **`mateu-bundle:server` defaults to Spring Boot 4.1.1**, the line the adapters are tested with.
- **IntelliJ / desktop: a long-running task never opens a modal window.** Every `LongTask` now runs
  in the IDE's Background Tasks (status bar, Background Tasks window); a blocking one also covers
  the Mateu view that started it — that view only — with its progress, Cancel and, for
  `.backgroundable()`, *Move to background*. The IDE stays usable throughout.
- **`DashboardLayout` is stable.** The `DashboardLandingPage` template produces it and renderers,
  demos and docs use it, so its deprecation is withdrawn in Java, .NET (`MATEU002`) and Python.
- **Python: a YAML shell's `variant: HAMBURGUER_MENU` is no longer accepted.** An unknown variant
  warns and counts as `AUTO`, as in Java.
- **The API check's baseline is `3.0-beta.55`** and its allowlist is back to the sentinel;
  `scripts/bump-example-version.sh` resets the allowlist whenever it moves the baseline.

### Added

- **IntelliJ / desktop: the inbox panel and tasks that survive a restart.** The bell opens the app's
  inbox with the All / Unread / Resolved filters and category groups of the other renderers. The
  tasks still running on a backend are remembered across IDE restarts (per backend, for an hour)
  and followed again in Background Tasks when the app is opened.
- **The phone app's bell catches up when the app comes back to the foreground**, so its badge counts
  what arrived while the app was away instead of waiting for the panel to open. The docs now say
  plainly what OS notifications can and cannot do on a phone: they are local, so a suspended or
  closed app posts none.

### Removed

- **The `?overrides=` URL parameter of the web client**: undocumented and unused, it let a link write the app state and beat the user's `@AppContext` selection.
- The dead `keycloak-js` dependency, `keycloak.min.js` and the `<!-- AQUIKEYCLOAK -->` marker of the Vaadin and Redwood pages.
- The inert Keycloak bootstrap of the served page (`IndexPage.Keycloak`, the `keycloak` field of
  `IndexPage.Spec`), left behind by the removal of `@KeycloakSecured`.

## [3.0-beta.55] — 2026-11-09

Everything since 3.0-beta.51 (beta.52 to beta.55).

### Changed

- **A constraint applies only to a field the user can edit.** A `@ReadOnly` or `@PlainText` field,
  one locked by a `@ReadOnlyUnless`/`@DisabledUnless` the user does not satisfy, and every field of a
  read-only view no longer carry their constraints to the browser nor have them re-checked on the
  server: a constraint nobody could fix blocked the submit. The server still never writes those
  fields. Java, .NET and Python alike (conformance cases `validation-locked`, `validation-unless`,
  `validation-read-only-view`).
- **Faster requests in apps with many screens.** Route resolution looks the route up in an index
  built once, instead of asking every `@UI` class on each request, and Mateu's settings are
  memoised instead of resolved through the framework's configuration on every read (an app whose
  configuration changes at runtime calls `MateuSettings.refresh()`; a Spring context refresh and
  Spring Cloud's `EnvironmentChangeEvent` do it for you). In an app with 200 routed classes a
  warm request is 17–40% faster.
- **The .NET and Python ports send `ETag` and `Last-Modified` with the renderer's assets** and
  answer a revalidation with `304 Not Modified`, as the Java adapters do: a repeat visit no longer
  downloads the bundle again.
- **The desktop app is built on IntelliJ IDEA Open Source 2026.3.** JetBrains stopped publishing
  IntelliJ IDEA Community after 2025.2. Its open-source successor, IntelliJ IDEA Open Source
  (Apache-2.0), now comes from the installers JetBrains attaches to the
  [intellij-community releases](https://github.com/JetBrains/intellij-community/releases). Each
  download is checked against a pinned SHA-256, and CI starts every packaged app before the release
  reaches installed apps. Apps installed from an earlier beta ask to be **reinstalled once**; their
  settings and list of UIs are kept. The Marketplace plugin still supports IntelliJ IDEA 2025.2 and
  later.
- **Calendars mark today on the phone too**, and the museum demo's calendar no longer pins the day it
  was generated as its month and as "Today": it opens on the current month.
- **A Collection Detail page shows one pane on a phone.** The list while nothing is selected, the
  selected record alone once a row is tapped (stacked, the list came back above the record). Tablets
  keep both side by side.
- **A long press on the phone app's back arrow goes back to the start of the section**, and picking a
  menu entry always opens it at its first screen — the one on view too. The menu also opens with a
  swipe from the left edge while the bar shows the back arrow.
- **The phone app follows Material 3 more closely.** Controls ripple on Android, the drawer has
  Material icons (`vaadin:*` tokens are mapped) and section headers, confirmations are Material
  dialogs, bottom tabs are Material's navigation bar, tab strips scroll when their labels would be
  cut, and a list's title, toolbar and search scroll away with its rows.
- **Android Back from a UI's first screen goes to My UIs** instead of leaving the hub app.
- **Signing out of a UI on the phone app ends the identity provider's session too** and draws a new
  session id. Register `mateu://auth` as a post-logout redirect at the provider.
- **A hidden UI on the phone app neither polls nor opens the sign-in browser,** and a refused sign-in
  does not reopen it for a minute. A link to a running UI asks before discarding unsaved edits.
- **Menu entries naming one view of a listing work on the phone app** (`reservas?vista=LLEGADAS_HOY`):
  the route's query seeds the listing's search, as on the web. Every tab of a TABS shell showed the same list.
- **A routed listing's toolbar shows once on the phone app** (the page's header shows it, the listing's
  copy stands down, and a button repeated in the page toolbar is one button).
- **An embedded island behind a mediator keeps what its host seeded on the phone app** (an `@Inline`
  `EditableView`'s `stayId`): sent on its loads, its reloads and its actions, and its LongTask streams.
  The front office's passport scan never reached the stay, and its progress never moved.
- **On the phone app,** a record's back bar no longer shows the raw route, a TABS shell's top bar hosts
  the screen's way back instead of stacking a second bar, a card around nothing is not drawn, a
  `@Notice` interpolates `${state.x}`, Redwood's `oj-ux-ico-*` icons draw as Material icons, and a
  wizard's progress is one compact row.
- **A wire `Dialog` is a Material dialog sized to its content on the phone app;** a `Drawer` stays a sheet.
  Text follows the Material type scale.
- **The Android build drops permissions it never used:** `SYSTEM_ALERT_WINDOW`, external storage and
  biometrics.
- **The Android release build is shrunk and obfuscated by R8,** with its resources shrunk too, and it
  no longer locks the screen to portrait: tablets and foldables rotate (Google Play asks for both).
- **A phone app built outside EAS asks for the `production` over-the-air updates** (the Play bundle
  built locally, the GitHub APK). It carried no update channel, so the updates each release publishes
  never reached it.
- **Desktop app: the navigator menu is a tree.** The app menu was a column of hyperlinks; it is now
  the IDE's own tree, with the selected row, arrow keys, expandable groups and type-to-search. Card
  menus keep their cards.
- **Desktop app: read-only values read as text.** A record's view mode showed every value as a
  greyed-out input (about 2:1 contrast). Values are now plain text you can select and copy, numbers are
  written in the UI's locale (`77`, not `77.0`), and a read-only field drops its required asterisk.
- **Desktop app: pages scale with the IDE font and get a margin.** Titles and other large text used
  fixed point sizes, so the IDE's zoom and font settings left them behind; they now scale with it.
  Composed pages (wizards, dashboards, welcome and item overview pages, YAML forms) no longer touch
  the window's edges.
- **Desktop app: the welcome hero's buttons sit in one centred row**, instead of one full-width bar
  each.

### Added

- **The .NET and Python servers close their documented gaps.** Both ports gain the 24 wire
  component types that were Java-only (`Grid` with column groups, `BoardLayout`, `CarouselLayout`,
  `Chat`, `MessageList`/`MessageInput`, `ContextMenu`, `MenuBar`, `Directory` — `DirectoryMenu` in
  C# —, `NotFound`, `VirtualList`, `CookieConsent`, `FormEditor`, `Workflow`…), YAML page templates
  (`template:`) and `type: AppShell` definitions, a listing's `rowRoute`, the editable views
  (`EditableView`, `AutoEditableView`, `MasterDetailView`), class-level `AutoSave`,
  `ViewToolbarButton`, `MainFilter`, `HiddenIn*`, `Section(sticky, columns, style)`, `Dialog`
  placement, the remaining action knobs (`sse`, `background`, confirmation texts, `href`, `js`,
  custom events), `MicroFrontend.chrome`, typed filter criteria for a `find` override and a route's
  `fixedParams` on the proxied leg, a page definition's `actions:`, `triggers:` and proxied
  listing/select sources, `@App(backLink)` and a YAML shell's `backLink`/`pageTitle`, page
  breadcrumbs, `@Inline` nested data-object forms, `HeroSearch` with a separate filters type
  (Python `HeroSearchListing[F, R]`), the fluent listing's grid options and a grid field's row
  detail, .NET length/pattern validation (`[StringLength]`, `[RegularExpression]`…); Python a
  class-level `read_only_unless`. **Static bundles from the ports**: `python -m mateu_ui.bundle`
  and `dotnet mateu-bundle` (the `Mateu.Bundle` tool) write the same bundle as
  `mateu-bundle:bundle`, held to one golden (`conformance/bundle`). New conformance cases pin all
  of it in Java, .NET and Python with empty allow-lists.
- **Progress is a task, shown the platform's way.** A `LongTask` no longer builds a dialog on the
  server: it reports a task (`Progress` command: title, text, fraction or indeterminate, "12 of
  300", state) and each renderer shows it natively — a modal progress for a blocking task, a task
  center (several tasks at once, kept when the user leaves the screen) for a background one, and on
  IntelliJ the platform's own background tasks. New, `@Experimental`: `.background()`,
  `.backgroundable()`, `.cancellable()` / `.onCancel(…)` (Cancel stops the work; only the caller who
  started the task can cancel it), `.retryable()` (a failed task offers Retry), `.resultAction(…)`
  ("Open report"), `.notifyWhenDone()` (the outcome lands in the inbox) and `step(text, done,
  total)`. A task that fails ends failed with the message the user sees. Existing `LongTask` code
  keeps compiling and working.
- **Messages say what they mean.** `Message` gains a persistence (`toast`, `sticky`, `inbox` — an
  error is sticky), any number of `actions` (Undo is one of them) and a dedup `key`; `position` is
  now only a hint for the web.
- **An inbox you act on, pushed live.** `AppNotification` gains a category, a severity, actions,
  a resolved state and a server-built detail; `NotificationsSupplier` gains `onNotificationAction`,
  `dismissNotifications` and `notificationDetail`; the bell groups, filters (unread / all /
  resolved) and dismisses. `LiveNotifications.publish(user, entry)` pushes a change to that user's
  open sessions only (apps with `@App(liveUpdates = true)`). IntelliJ shows messages and inbox entries
  as platform notifications. Java, .NET and Python.
- **Publish a design from Figma as a UI with no backend.** The Mateu Publish plugin reads the open
  file, builds a static site and uploads it to Netlify or Cloudflare Pages, or hands over a zip. It
  needs no Figma token, no Java and no repository.
- **The Mateu UI Kit says more.** A text or number field can name its stereotype (`email`, `money`…),
  a select or radio group where its options come from, and native slots and component properties
  replace the old `#config` layer. The kit is on [Figma Community](https://www.figma.com/community/file/1701291643502429777).
- **A task survives a reload.** Reloading the page (or losing the connection, or sending the phone
  app to the background) no longer cancels a running task: the renderer remembers its tasks for the
  session, asks the server which are still there (`_progress-tasks`) and follows them again
  (`_progress-resume`) — the task center fills up again. A task nobody follows is cancelled after a
  grace period, 60 s by default (`mateu.progress.reattach-grace-seconds`; 0 = the old
  cancel-on-close). Only the caller who started a task can see or follow it again. `@Experimental`;
  Java, .NET, Python and every renderer.
- **"About 2 min left".** A determinate task gets the server's estimate of the time left
  (`ProgressDto.etaSeconds`), only once the observed rate makes it honest — never for an
  indeterminate task. Same rules in the three backends (`conformance/progress/eta.json`), worded by
  every renderer in English and Spanish.
- **Notifications of the operating system.** `@App(osNotifications = true)`: a new inbox entry and a
  background task that finished show as OS notifications while the app is not in front — the Web
  Notifications API (permission asked only when the user clicks "Notify me on this device"), local
  notifications on the phone app (`expo-notifications`; no push service — a new store build,
  versionCode 200003), system notifications from IntelliJ. `@Experimental`.
- **Inbox messages are kept.** A `Message` with persistence `inbox` to a signed-in user is stored
  (`InboxStore` — implement it to keep entries anywhere; the default is in memory, bounded) and
  pushed to the user's other sessions, so it is still in the bell after a reload. `@App(inbox =
  true)` shows the bell without a `NotificationsSupplier`. `@Experimental`; Java, .NET and Python.
- **Cards drag on the phone app.** On a kanban board a long press lifts a card; it follows the finger
  and the board scrolls near the edges. Dropping it runs the board's move action, as on the web.
  The Move menu stays, for screen readers and for whoever prefers it.
- **About Mateu on the phone app.** An ⓘ on the hub's bar shows the app version and build, the Mateu
  release, and which code runs — the built-in bundle or an over-the-air update and when it was
  published. "Check for updates" downloads the latest update and restarts on it at once.
- **The Vaadin page shows a loader while its bundle downloads.** Before the renderer's JavaScript
  ran the page painted nothing (about 4 s of a blank screen on a 3G phone); a CSS-only spinner now
  shows after 0.7 s and goes away when the app starts. It respects dark mode and reduced motion,
  adds no script (the page still runs under `script-src 'self'`) and is served by the .NET and
  Python ports too, which use the same page.
- **Static bundles ship pre-compressed files.** `mateu-bundle:bundle` writes a `.gz` next to every
  text file (`-Dmateu.bundle.precompress=false` skips it), so nginx `gzip_static`, Caddy
  `precompressed` or a CDN origin serves them gzipped: the static VCN demo's first load on a 3G
  phone went from 14.4 s to 4.3 s on such a host. See *Deploy › Static UI › Hosting*.

### Fixed

- **A required field inside a page template is validated.** A definition-only page with a
  `template:` (a guided process, say) ran its action with the field empty.
- **A radio group lists the options of its `optionsSource`.** It drew an empty group.
- **The buttons of a record page work on a crud declared `Crud<Object, ...>`.** Since beta.42 the record was rebuilt
  from the crud's view class; with `Object` there was no record, the method never ran, and the page went blank under
  the title "Object". The record now comes from the crud's `view()`.
- **The IntelliJ plugin installs on current IDEs again.** It was capped at the 2025.3 line, so the
  Marketplace marked it incompatible with IntelliJ IDEA 2026.1, 2026.2 and 2026.3. The cap is gone, and
  every pull request and release now runs the JetBrains plugin verifier against 2025.2, 2025.3 and
  those three lines.
  The desktop app moves to IntelliJ IDEA Community 2025.2.6.4 (the latest patch of its base).
- **Open items of the October UX review, closed before GA** (status table in
  `design/ux-review/*-findings.md`, "Estado 2026-11-08"):
  - **Nothing pushes a phone page sideways any more.** A form's row of buttons wraps, and a
    `@FoldedLayout`'s sections stack under 20rem instead of the second one being cut off at the
    screen edge (Java, .NET and Python lay the row out the same way).
  - **Planning board blocks read on any colour**: when neither the light nor the dark ink reaches
    4.5:1 on a block's own colour (violet), the text is black. Its scrolling frame takes the focus,
    so a keyboard can scroll it.
  - **A disabled resource-grid card is `aria-disabled` and out of the tab order**; the selected one
    says it is pressed, and its status chip keeps its contrast.
  - **The rich-text toolbar, the chat's attachments and the saved-view star use the icon set**, not
    emoji; the star is a named toggle with its pressed state.
  - **Phone app:** a listing's selection boxes are one named checkbox each again (the Material
    migration had nested Paper's own checkbox, named by its icon glyph, inside ours) and a row's
    chevron is no longer a button inside the row; a month calendar opens on its agenda on a phone,
    the grid one tap away; a record pushed over its listing drops its «Back to list», which the
    back arrow already is; every font size is a step of the type scale (pinned by a test).
  - **An unreadable page in `specs/ui` is reported once**, by its own loader, instead of a second
    warning that called it a "route file".
- **Desktop app: YAML record pages work again.** A YAML page's title showed the raw `${state.name}`
  and its toolbar (Edit, Back to People) was missing, so a record could be neither edited nor left.
  Its header is now the same as any page's. `${state.x}` also works in texts, images, avatars, badges,
  links and Markdown. A button with a `route` navigates there, in the page and in the IDE toolbar,
  instead of sending its action id.
- **Desktop app: the primary button is the platform's default button.** It used the "Got It" tooltip
  style, which was unreadable (dark text on dark grey) in the light theme.
- **Desktop app: boards and skeletons follow the theme.** Kanban columns and loading skeletons used
  fixed light greys, which showed as white slabs in a dark IDE. Kanban card titles are no longer cut
  early by the card's menu button.
- **Desktop app: foldouts are readable.** Each panel keeps its declared width and the row scrolls
  sideways, as on the web; panels used to be squeezed into slivers. Markdown now draws headings,
  tables, numbered lists, code and links (it showed `###` and `| Date | Concept |` as typed).
- **Desktop app: long text wraps**, instead of being cut at the edge of its column.
- **Desktop app: images load without freezing the IDE.** An image URL was fetched while the screen
  was being drawn, so a slow image host froze the window.
- **Desktop app: the RAIL wizard's form fills the row.** The form kept its narrow preferred width beside
  the step rail; `flex` sizes in a row are now honoured, including fixed widths.
- **A listing's page header sends each toolbar button once.** A button declared
  `@ListToolbarButton` + `@Toolbar` (the documented way to give a bulk button its look) reached the
  page toolbar through both annotations and was sent twice; the listing's copy, which carries the
  selection guard, is the one kept.
- **A server-paged REST listing no longer stops at its first page (phone app).** A source with a
  `totalPath` was fetched once and paged on the device: 77 astronauts showed as "20 total".
- **Tree listings open on the phone app.** Rows lost their `children`, so only the roots showed.
- **Picture columns show pictures on the phone app** in cards, list rows and tables, not the url.
- **A data-authored shell's inbox, search and context pickers work on the phone app.** Their REST
  sources were never read. The shell's source catalogue is now known before its first screen, which
  also stops listings failing on a url that was not resolved yet.
- **A failed REST listing says so on the phone app,** with Try again, rather than "No data"; offline
  errors read in plain words.
- **On the phone app, page templates that own their header no longer repeat the title,** banners
  interpolate `${state.x}`, buttons read on dark bands, and a refused save no longer names fields by
  their ids.

### Removed

3.0.0 is the first stable release and keeps no compatibility with the 3.0 pre-releases (alphas,
betas, release candidates): everything they deprecated, and every alias kept for them, is removed.

- **`AppVariant.HAMBURGUER_MENU`** (Java, YAML `variant:`, .NET/Python strings, and on the wire —
  renderers no longer accept it) → `HAMBURGER_MENU`.
- **`@KeycloakSecured`** → your framework's authentication (an OIDC login / resource server), or a
  `PrincipalResolver` bean. The annotation processors no longer read it or index it.
- **`BadgeSupplier`** → `HeaderBadgesSupplier`.
- **`Button.getActionId()`** → `Button.resolvedActionId()`.
- **`ContentLayout`** (Java, .NET, Python, YAML `type: ContentLayout`) → a `ResponsiveGrid` with named
  areas (`@Aside` already composes one). The wire type `ContentLayoutDto` stays.
- **`@GenericClass`** → declare the field with its type argument (`List<MyDto>`).
- **`@List`** (`io.mateu.uidl.annotations.List`) → `@BulletedList`.
- **`ActionType`**, **`ActionPosition`**, **`ActionStereotype`**, **`ActionThemeVariant`** →
  `@Toolbar` / `@Button` / `@Hidden`; `ButtonStyle` / `ButtonColor` / `ButtonVariant`.
- **`Binding`**, **`BindingSource`**, **`ClientSideEvent`**, **`Destination`** → binding by convention,
  `UICommand.dispatchEvent` + `@SubscribeTo`, `UICommand.navigateTo` (or return a `URI`).
- **`ListAdapter`** → `Listing<Row>`.
- **`io.mateu.uidl.layout.ColumnLayoutSelector`** → declare `gridLayout()`.
- **The settings `mateu.layout.inference` and `mateu.page.inference.disabled`** (.NET switches
  `Mateu.LayoutInference`, `Mateu.PageInference.Disabled`) → `mateu.layout.inference.enabled`,
  `mateu.page.inference.enabled`. The old names are now ignored.
- **Core: `JwtExtractor`** → `IdentityResolver`; **`application.runaction.DeclaredRestMethod`** →
  `io.mateu.core.domain.DeclaredRestMethod`; the static `wrap` / `getState` / `withoutRestricted` /
  `getAppRoute` of `ComponentStateHelper` and `RunActionUseCase` → `ComponentState`;
  `RunActionUseCase.SECRET_ENV_PREFIX` / `secretEnvName` → `SecretResolver`.
- **.NET `[Secured]`, Python `@secured`** → `EyesOnly(permissions = …)` on the class.
- **Python `Size`** (the length constraint) → `Length`; **Python `components.Step`** → `ProgressStep`.
- **`@App(accentStrip)`, `@App(accentStripSeed)`** and core's **`AccentStrip`** generator (no effect
  since no renderer draws a strip) → nothing: remove them; the accent is `@App(accentColor)`.
- **`AppShell`'s pre-`ai` constructor** → the canonical constructor or `AppShell.builder()`.
- **The YAML key `definition:`** on a route entry → `layout:`; **the YAML key `modelView:`** on a page
  definition → `viewModel:`. The old keys are no longer read (nor in the schemas, the IDEs or the
  visual editor).
- **The endpoint `POST …/mateu/v3/components/_/action`** → `POST …/mateu/v3/sync/{route}` (every
  renderer already used it; Redwood and the visual editor moved too). The Java adapters now answer
  only `v3/sync/**` and `v3/sse/**` for actions, instead of any `v3/<operation>/**`.
- **The pre-rename Maven ids** (`uidl`, `core`, `mvc-core`, `vaadin-lit`… — the relocation poms and
  their entries in `mateu-bom`) → the `mateu-*` artifacts.
- **Python's pre-rename packages** `mateu_uidl`, `mateu_dtos`, `mateu_core`, `mateu_fastapi` →
  `mateu_ui.uidl`, `mateu_ui.dtos`, `mateu_ui.core`, `mateu_ui.fastapi`.
- **.NET type forwards** of `RouteEntry`, `IRouteEntrySupplier`, `IMenuSupplier`, `IAppSupplier`,
  `AppShell` and `MateuForbiddenException` from `Mateu.Core` (they live in `Mateu.Uidl`; source code
  is unaffected, only binaries built against a pre-release relied on them).
- **Rich text stored as a Quill Delta** (the pre-release editor's format) is no longer converted: a
  rich-text value is HTML.
- **The wire's never-produced types** `Result` and `Stepper`, the `AppDto` members `accentStrip` /
  `generatedAccentStrip` (never sent) and the unreachable pre-3.0 DTOs of `mateu-dtos`
  (`JourneyDto`, `ViewDto`, `PageMainContentDto`, `SearchFormDto`, `BadgeColorDto`… — 28 types).
  `wireVersion` stays `3.0`: no 3.0.0 renderer or server produces or reads any of them.
- **Figma → YAML**: a Section whose content slot is empty no longer takes the layers that follow it
  (the convention of libraries older than native slots) — put the fields in the slot.

### Experimental

- **What joined the API after the freeze is experimental in 3.0.0.** The GA review marked the
  additions of the betas that were not marked yet — Java: `@NoCrudNavigation`, `DetailContentSupplier`,
  `@AI(followLabel, followingLabel)`, `Direction.parse`, `Image.alt`, `ProgressSteps.resultTitle`,
  `MicroFrontend.resolvedByServer`, `RouteTable.Match.params(incoming, query)`,
  `HttpRequest.getRemoteAddress`, `GeneralOverview.recordLabel`/`label` (and `@Internal` on plumbing:
  `forTheClient`, the archetypes' `bindRequest`, `MultiView.wrapView`); .NET: the same features
  through the port's doc-comment convention. The full list per backend is on the
  [stability page](https://mateu.io/reference/stability-and-versioning/#recent-api-experimental-in-300).

## [3.0-beta.51] — 2026-11-04

### Added

- **Follow mode in the AI chat panel** (web; Java, YAML, .NET, Python). A robot button in the chat
  header lets the user choose whether the view follows the assistant. On (the default, as before) it
  reads **Following** («Siguiendo»), filled, and the agent's `navigation-requested` and
  `render-screen` move the content as they arrive; off it reads **Follow** («Seguir»), outlined, and
  they wait on the reply as buttons the user clicks when they want to see them, so the screen no
  longer changes under them with every agent action. Other agent events keep applying; the choice is
  remembered per browser. Both texts are the app's to set: `@AI(followingLabel, followLabel)`,
  `[AI(FollowingLabel, FollowLabel)]`, `@ai(following_label, follow_label)` (`AppDto.followingLabel`
  / `followLabel`).

- **The AI chat in a YAML app shell** (Java). `type: AppShell` takes an `ai:` block — `sse`, `mcp`,
  `upload`, `followingLabel`, `followLabel` — the data twin of `@AI` (`io.mateu.uidl.data.AppAiChat`,
  `AppShell.ai`), so a data-authored app gets the assistant without a Java class. The pre-`ai`
  `AppShell` constructor stays, deprecated.

### Fixed

- **A field's `initialValue` no longer overwrites a loaded record (Vaadin).** A field declaring one
  announced it as an edit when it mounted, and edits are defended against what arrives later, so a
  YAML page with `data:` showed the default instead of the record, and saving it wrote the default
  to the API (a `DONE` task saved as `BACKLOG`). It also marked the untouched page as dirty.

- **Redwood tables no longer lose rows (Redwood).** A listing fed by a REST source keyed its rows by
  the identifier column, which may repeat (a day, a task's title), and `oj-table` drew one row per
  key: `/visits` showed 10 of its 25 rows. A repeat now gets its occurrence in the key.

- **A required select is no longer filled in unasked (Redwood).** A field whose options came from a
  source took those options as its value, and `oj-select-one` answered with the first one, which the
  form then saved. An artwork created with only a title landed in the first museum of the list.

## [3.0-beta.50] — 2026-11-04

### Fixed

- **An avatar can be an address relative to the site.** The comment thread, the org chart and the
  testimonials of the Vaadin renderer took anything not starting with `http` or `data:` for initials, and
  wrote a path like `/photos/a` in the circle; now it draws the image.

- **Redwood: a primary column's image is 2rem, as on Vaadin.** At 1.25rem, initials could not be read.

## [3.0-beta.49] — 2026-11-03

### Fixed

- **A YAML page can ask before losing unsaved changes** (`confirmOnNavigationIfDirty: true`, the twin of
  `@ConfirmOnNavigationIfDirty`): until now a menu click or a previous/next arrow discarded what was typed
  on any page without a class behind it. A REST action that succeeds settles the changes when it declares
  `validationRequired` or a `successRoute`. A button with a route now asks too, on Vaadin as on Redwood.
  The space and museum editing pages declare it. Java and the
  web and Redwood renderers; not in the .NET and Python YAML builders yet.

- **A page's previous/next arrows, the remaining cases.** On Vaadin a drawer's arrows read a relative
  `peerNav` route against the current URL; they now navigate inside the app and close the drawer. On
  Redwood a page foldout that is not a declared `FoldoutPage` lost the page's `peerNav` (it owns the
  header, so nothing drew it): it now fills the layout's own arrows; and an arrow or a route button
  naming another mount's path loads it in the browser.

- **Redwood: a foldout panel shows a scroll bar only when its content does not fit.** The room left for
  the paging dots overflowed every panel by a constant 32px, whatever it held and however tall the window.

- **Redwood: saving a record no longer wipes a select nobody touched.** `oj-select-one` drops a value that
  is not among its options (a loan's closed exhibition, when the choices are the open and planned ones) and
  that counted as an edit, so saving sent the field empty. The value now survives, as on Vaadin; the field
  still shows blank, because the options do not hold it.

## [3.0-beta.48] — 2026-11-03

### Fixed

- **Redwood**: a subheader with more options than fit no longer runs past the edge of the window: what doesn't fit goes into a «More» menu at its end, as on the web renderer.

## [3.0-beta.47] — 2026-11-03

### Fixed

- **Redwood: a tree listing (`gridLayout: tree`) folds.** It drew every level always open, with the
  names indented and no way to close a branch; now each parent has a chevron, as on Vaadin. Folding
  makes no round trip, a click elsewhere on the row still opens the record, and a new search or filter
  opens the tree again so a folded branch never hides a match. A tree's columns no longer offer a sort.

- **A page's previous/next arrows work everywhere.** On Vaadin a relative `peerNav` route was read
  against the current URL (`/astronauts/astronauts/9`); the arrows now navigate inside the app, like
  a breadcrumb, and ask about unsaved changes. On Redwood `peerNav` was ignored by the Item Overview,
  General Overview and `FoldoutPage` templates; it now fills their own previous/next.

## [3.0-beta.46] — 2026-11-03

### Fixed

- **Web**: browser Back to a listing from a record opened from it left the grey rows for ever on Vaadin: the tab's structure cache handed out the objects on screen, whose OnLoad had already fired, so the search never ran. It now stores and hands out copies.

## [3.0-beta.45] — 2026-11-03

### Fixed

- **A menu entry whose route is its group's route opens its page, not the group's index** (Java,
  YAML and `@Menu` shells). The group «Launches» answers at a route derived from its label
  (`/launches`); its entry «All launches» names `route: launches` explicitly. Opening `/launches`
  showed the group's section index (Launch calendar, All launches, …) while the breadcrumb already
  said «Launches › All launches» — on the space demo, also for «Missions › All missions». An
  explicit leaf route now wins over a group's derived one: the section index is only served when no
  entry of the menu claims that route, so group routes nobody claims keep their index. .NET and
  Python serve no group index and already resolved the leaf.

## [3.0-beta.44] — 2026-11-03

### Fixed

- **Web: Back and Forward within a listing search again in place** (review M6). Between two states
  of a listing (`?page=1 ↔ ?page=2`, a filter, a sort) the whole app was re-mounted and the route
  reloaded; the listing now marks the history entries it writes and searches again on its own. A
  run of picks in one multi-select panel is one history entry, a default saved view applied on
  opening replaces the entry instead of adding one, a refused Back ("unsaved changes") returns to
  the URL the user was really on, and two listings on one page keep apart in the query string
  (the second prefixes its keys with its id).

- **Web: a page's width is its own** (review M16). An embedded island (an `@Inline` view, a
  component tree in a form, a micro frontend) no longer decides the host page's width — a board in
  an island made the host bleed, an island's declared edge-to-edge did too. Only the server's
  DEFAULT 900 px column is lifted on full/edge pages: a view that asks for a column
  (`@Style(StyleConstants.CONTAINER)`) keeps it. A YAML page draws at the same width whether or not
  its route seeds it, and a bundle's YAML page takes its page type from its `template:` or its
  `type: Listing`, as the server does.

- **Web (Vaadin): small fixes from the final review.** A Kanban `color` that is not a colour (a
  live row's `red;background:url(…)`) never reaches a `style`; picking a move from a card's menu
  keeps the keyboard on the card; a select whose value comes as an option keeps a `0`; a list
  holding both `"25"` and `25` answers the one picked; radio groups send back the option's own
  (numeric) value; a `mailto:`/`tel:` row route opens on a row click as it does from its link; and
  the identifier link of a row keeps the app's mount (`/back-office/people/3`).

- **The proxied leg evaluates a source template like the browser** (Java, .NET, Python, Redwood,
  React Native). `${1e3}` was empty on the server, `===`/`!==` compared loosely (`n=1 === '1'` was
  true), `${state.q[0]}` and any method call (`.toLowerCase()`) rendered empty: the server's
  `ProxyExpression` now reads exponents, indexes strings, compares strictly, and runs
  `Math.round/floor/ceil/abs/min/max` and the pure string/number/list methods (`toLowerCase`,
  `toUpperCase`, `trim`, `includes`, `startsWith`, `endsWith`, `indexOf`, `slice`, `substring`,
  `padStart`, `padEnd`, `toFixed`, `join`, `toString`). Redwood and React Native gained what they
  lacked of it; 11 new `source-templates.json` cases run on every leg. **Behaviour change**: a
  proxied `===` is strict now, as it always was in the browser.

- **`proxy_unsafe_template` also flags a url whose host a client value would choose**
  (`${state.base}/x`, `https://${host}/x`): only a `${secret.X}` may name the origin, so the proxied
  leg refuses the call (Java, .NET and Python validators).

- **.NET and Python: `forEachSelectedRow` on a proxied source runs once per selected row** on the
  server, like Java — a failed row answers "N of M failed" with what the service said — and the
  action's parameters (a kanban move's `_toColumnId`) reach `${state.x}` on the ports' proxied leg.
  React Native's bulk call used to run once with the page state there.

- **CRUD write gates agree in Java, .NET and Python.** Java refuses a forced "Save and next" the
  crud's display disables (403, not "not handled"); Python's `Crud` gains `can_create()`,
  `can_edit()` and `can_delete()` (they take New/Delete/Edit away and refuse the writes) and refuses
  a forced `new`, `/new`, `edit`, `/{id}/edit` or disabled `save-and-next` with a 403 instead of an
  empty answer; .NET refuses New and `/new` when `CanCreate` is false (the creation form used to open
  and only its save was refused), Edit and `/{id}/edit` when `CanEdit` is false.

- **.NET and Python: a deep link to a dotted id is a route** (`/people/ana.perez`, `/versions/1.2`):
  a file is an asset extension, as Java's `SpaFallback` reads it — any dot used to mean a file (404).

- **.NET `Dev = false` and Python `live_reload=False` win over `MATEU_DEV=true`.** .NET still mapped
  the dev endpoints, and Python's manifest advertised `devEvents` it did not serve (the apps retried
  the 404 every 30 s). A Python 403's error message has duration 0 like every error (it sent 5000).

### Fixed (natives and Redwood — final review, remaining items)

- **Desktop: a link asks before the hub calls its address** (M13). A `mateu://add?u=…` link can come
  from any web page: the app now shows the address and asks before it fetches the manifest or walks
  up a page's path. A local port is never followed to another address (no redirects from loopback),
  and an address that answers without a Mateu manifest (a 404/405 from any web server) is no longer
  added as a UI.

- **Redwood: two nested listings with the same toolbar action each send their own selection** (M17).
  A nested listing's toolbar button names its listing; two identical listings get their own keys
  (by component id; a generated UUID is left out), so they no longer share rows or selection.

- **Redwood live boards**: a card's texts are its row's data and are never evaluated as `${…}`; a
  second move made before the first answered no longer erases it (each pending move is dropped when
  ITS action answers); two identical boards on one page keep their own items.

- **React Native: a flow's `NavigateTo` interpolates its destination** (`orders/${state.id}`, each
  value percent-encoded), like the web's `resolveFlowCommand` (M4). An empty REST answer (a 204
  delete) is a success with nothing to merge, not a parse error (A21). A background manifest refresh
  that finds the UI now needs a newer app no longer unmounts the screen on display: it says so above
  it, and the next open asks for the update.

- **Desktop sign-in**: signing out or removing a UI asks the provider to revoke the refresh token
  (RFC 7009, when its discovery names a `revocation_endpoint`); a token stored under an earlier
  provider or client is deleted when the new one is stored; the issuer's host is compared
  case-insensitively; a refresh runs once per session for the whole app (it was per project).

- **Desktop**: an over-long numeric `wireVersion` is compared instead of throwing (it hung
  "Opening…"); the updater's plugin download is bounded (512 MB) and its staging folder is deleted
  without following links (the `/Applications` class of bug, #1000 — the CI guard now covers the
  plugin's sources too); `tel:` row links open; a card click keeps its row's own `_` keys; the focus
  stays on a card moved from the keyboard.

- **Live reload on the phone and the desktop app** asks the manifest again, with the reconnect
  back-off, while the server is still starting — opened together with "Run Mateu App (Live)", it
  used to find nothing and stay off.

### Corrections (to earlier entries)

- The entry that gave Python `canX()` gates was premature: Python's `Crud` had no `can_create` /
  `can_edit` / `can_delete` until the entry above.

- "A static bundle has no hash at all" (structure ETag): exported entries do carry a structure hash;
  what a bundle has no use for is the server's omission of an unchanged structure.

## [3.0-beta.43] — 2026-11-02

### Fixed

- **Redwood: date fields write and read dates in the UI's language.** Every `oj-input-date` /
  `oj-input-date-time` (the page form, the crud drawer, the dialog, the `List<Row>` row editor, a
  date range's two ends, the island) and the listing's range filters now carry a converter of their
  own in the UI locale — the page's language refined by the browser's region, the rule the Vaadin
  date pickers follow (#1004) — instead of JET's default one, which used whatever locale JET booted
  with: a Spanish interface could show a typed 15/2/2041 back as 2/15/2041 and read 5/2 as May 2nd.
  The range filters' «From»/«To» and the renderer's own Add / Add selected / Search / Done / Yes / No
  are chrome texts now (they were fixed English, or fixed Spanish).

- **A crud's built-in buttons speak the UI's language** (Java; Vaadin and Redwood alike). New, Save,
  Save and next, Cancel, Delete, Edit, Add another, Back to list, Import, History and the drawer's
  New / Edit title were English in a Spanish UI — «Save» next to Redwood's own «Cancelar». They pass
  through the app's `Translator` (so an app can still translate or rename them), and when it leaves
  them as they are, Mateu's own words come out in the request's language (`Translator.locale`, else
  the browser's `Accept-Language` — the language the client draws its chrome in) from a small
  catalogue of its own (`BuiltInTexts`, Spanish for now; the wizard's Save / Save and close / Skip,
  the calendar's Today and the optimistic-lock dialog's Reload / Overwrite benefit too). A label an
  app writes itself (`newLabel()` returning «Add a title») is left as it is; with no language, or one
  the catalogue lacks, they stay English. A static bundle's raw render keeps English.

## [3.0-beta.42] — 2026-11-02

### Added

- **An embedded `MicroFrontend` keeps out of the host page's chrome: `chrome(NONE | COMPACT | PAGE)`**
  (Java, Vaadin and Redwood; experimental). With any value the micro frontend is a block of the page,
  not a page of its own: the renderers apply no window title, history push or favicon from it, its
  navigation does not touch the address bar, and it draws no breadcrumb — before, each load renamed
  the browser tab after the remote, so the host page's title never stuck. Its requests carry
  `embeddedChrome` and the server answering them strips those commands too (also for `resolve =
  SERVER`, whose host now asks the remote as embedded and keeps the chrome for later interactions).
  `NONE` hides the remote page's header, `COMPACT` keeps only its actions, `PAGE` keeps title and
  actions. Without `chrome`, nothing changes. Wire: `MicroFrontend.chrome` and
  `RunActionRqDto.embeddedChrome`, both optional.

- **A foldout panel whose author did not decide is open while it fits** (YAML, all renderers). A
  `FoldoutPanel` with no `open:` now reaches the wire as `autoOpen: true` (`FoldoutPanel.autoOpen`,
  `@Experimental`; .NET `AutoOpen`, Python `auto_open`) instead of a silent `open: false`: the
  renderer opens such panels in declaration order while the row has room for each (its `width`,
  else 22rem, after the overview, the panels declared open and a strip per other panel), folds the
  rest, re-decides on resize, and a hand toggle wins until the next page. A museum exhibition at
  1600px used to show "Loans" and "Budget and visitors" folded beside empty space. `open: true/false`
  and every Java panel are unchanged. One rule in libs/mateu, Redwood, React Native and IntelliJ,
  pinned by `conformance/client/foldout-auto.json`; the browser expander applies the same default.

### Fixed

- **A crud's record page keeps its custom content after one of its own buttons** (Java). On the
  record page of a crud or a Navigable listing whose record implements `DetailContentSupplier`, a
  `@Toolbar` method of the record that answered the record (`return this`,
  `List.of(this, Message.success(...))`) ran against the record on its own, and its answer replaced
  the page with a bare reflected form of it: no Back to list / Edit, and none of the record's
  content — blank below the header when its fields are `@Hidden` and its inputs fluent `FormField`s
  inside `detailContent`. Those buttons now bubble to the crud as `action-on-view-<method>` (like a
  `@ViewToolbarButton`, keeping the method's `@Action` settings), and an answer of the record — or
  nothing, or the record with messages, also from a `@ViewToolbarButton` — re-renders the record
  page in place exactly as the view route draws it, route kept, messages shown. An answer of only
  messages still shows the record reloaded from the store (return `List.of(this, Message…)` to keep
  the values typed in the page). `@RestAction` and `Flux`-returning record methods keep their plain
  ids.

- **The calendar speaks the UI's language** (Vaadin and Redwood). A Spanish UI showed «noviembre de
  2026» over a `MON TUE … SUN` header, with `Today · Month · Week · List` in the CalendarPage toolbar:
  the weekday row was hard-coded English, the other dates used the browser's locale instead of the
  UI's, and the toolbar's built-in labels reached the screen in English whenever the app's
  Translator did not know them. Weekday and month names now come from `Intl` in the UI's locale
  (`<html lang>` set from `AppDto.locale` — the same locale source as the date pickers, now shared
  in `libs/mateu` `uiLocale.ts`), and the view names, *Today*, *+ Create* and the cells' event
  counts from the chrome catalogue (`calendarToday`, `calendarMonth`, `calendarWeek`, `calendarDay`,
  `calendarList`, `calendarCreate`, `calendarOneEvent`, `calendarEvents`; es/en). A toolbar label
  the app's Translator did translate is drawn as it came.

- **Redwood: a foldout panel taller than the window can be read to the end.** Spectra fixes every
  panel to the row's height and takes the wheel for its carousel, so "The works" of a museum
  exhibition (a grid of cards) was cut at the bottom with no way to reach its last rows. An open panel
  now scrolls inside, and the wheel over it scrolls the panel while it has room before paging the row
  (`poc/foldouts.mjs` `installFoldoutPanelScroll`). The Vaadin shell already grew the panels.

- **Redwood: a field's help (`@Help`, a `DescriptionSupplier`) is shown.** The server sends it as the
  field's `description` and Vaadin draws it as helper text under the field; Redwood dropped it. It is
  now the field's Redwood instruction text — JET's `help.instruction`, which the inputs draw under
  the field (text-like inputs while they have the focus, switches, radios and checkbox sets always)
  and read to assistive technology — on every field kind and every copy of the field templates: the
  page form, the crud drawer, the dialog, the wizard, the island and the `List<Row>` row editor. A
  widget JET does not own (`@Searchable`, file / image capture, colour, rich text, markdown, stars,
  a nested list in the row editor) draws the same text under its value.

- **Redwood: an action that re-renders the form in place keeps the scroll position.** An editor's
  `@Button` at the bottom of a long crud edit form re-renders the form in place (same component id
  and type); the page jumped back to its top. The scroll (the window's and that of a scrolled
  container holding the focus) and the focus of the pressed button are now put back once the answer
  is painted, until the reader scrolls, types or clicks. A navigation, a route flip (a row to its
  detail) or a host replaced by another component still start at the top.

- **A record page's tab is named after the record, never its id** (Java, web). A definition page
  whose title waits for its record (`title: ${state.name}`) was named by the route's last segment
  until the record landed — `/missions/6` read "6", its Edit page just "Edit" — and on an in-app
  navigation a late server title could overwrite the record's name for good. The fallback now
  humanizes the route PATTERN, skipping parameters and numbers (`missions/:id` → "Missions"), and
  once the page has named itself for a location a later fallback for the same location keeps it.

- **A menu group's own route opens an index of its entries under a data-authored shell** (Java).
  The menu gives each group a route derived from its label (`Solar system` → `/solarSystem`); under
  a `type: AppShell` it answered "Page not found" (the group carries no path, only the menu derived
  one), while a Java shell already showed the section index. Both now answer the index, it names
  the window after the group, and a YAML entry is linked at its own mount-relative route.

- **Web: an identical read in flight is shared, not repeated.** A record page whose route `data:`
  and a listing over the same record asked the API twice for `/missions/6` within 10 ms;
  `fetchExternalJson` now hands both callers the one response (each its own copy). Writes are never
  shared, and nothing is cached once the call settles.

- **Vaadin: a Gantt spanning decades fits its lane.** The axis drew one header cell per month — about
  780 for 1961–2026 — which pushed the lane into a long horizontal scroll with one or two bars in
  view. Its unit now follows the span (months, quarters, years, decades: `ganttScale` /
  `ganttTicks` in libs/mateu).

- **Vaadin: card images are named by the card's title** (listing cards, card lists) instead of an
  empty `alt`, and a tree listing hands its grid the row count, so the browser console no longer
  warns that the grid "needs the total number of items".

- **Redwood at phone width and back (live crawl of the demo sites).** A DataManagement page's docked
  panels stay closed below 600 px — JET turns them into a full-screen sheet there, which hid the
  listing on load — and dock again once the window is wide; a panel left open across the breakpoint
  used to stay in JET's z-order container and push the whole shell down by its height (438 px on
  /loans). A MENU_ON_TOP / TABS shell folds its menu strip into a ☰ navigator at phone width (the strip
  scrolled sideways with half the entries off screen), and a long listing title ends in an ellipsis.

- **Redwood: `gridLayout: masterDetail` opens the clicked row's fields beside the list** (an end panel;
  a full-screen sheet on a phone). The table ignored the declaration and a row click did nothing.

- **Redwood: a RouteLink button always navigates.** A header painted from a projection that lagged a
  slow load handed over its id without the route and the action went to the server (403); every
  action is now checked against the screen's RouteLink buttons before it leaves, and one whose
  record has not loaded yet sends nothing.

- **Redwood: a YAML page is headed by its own title and subtitle** (a page served as a client-side
  tree took the menu label: «Launch sites map» for «Launch sites»), and a listing page shows its
  subtitle.

- **Redwood: a YAML guided process can be walked by its steps**: the rail drew every step disabled
  (faint, not clickable, the current one indistinguishable). Text, number and text-area fields show
  their `placeholder`.

- **Redwood: a Gantt's axis unit follows its span** (months up to 18 months, quarters up to 54, then
  years), as the web renderer's does: a six-decade plan drawn by months and weeks had negative tick
  widths and one task on screen.

- **Redwood console noise**: an oj-table fetch the table aborted itself no longer surfaces as an
  uncaught «Aborting stale fetch»; leaving a DataManagement page no longer fails the navigation chain
  («Cannot read properties of null (reading 'end')»); banners carry their keys (VB's «No keys were
  specified» warning); a foldout's last content clears its floating paging dots.

### Fixed (security — final independent review)

- **A `@ReadOnly` `EditableView`/`AutoEditableView` refuses writes, not only its Edit button** (H1).
  The `/edit` route and the `edit`/`save` actions answer 403 when a request names them; they used to
  run, and a forced `save` persisted. `AutoEditableView.save` re-checks the editor's bean-validation
  constraints on the server, as a CRUD save does.

- **The structure cache no longer stores a page's values** (H2). The server's structure ETag covers
  the structure only — a page whose values changed (an edited record, a clock) gets the small
  state-only answer, with its values on the fragment state —, and the browser persists only the
  structure: the values a page was opened with stay in the tab's memory, so another tab, a reload or
  another user of the browser never sees them painted. Signing in or out clears the cache.

- **The unsupported-component placeholder shows the wire type name as text** (H3): a name carrying
  markup (an agent push, a foreign remote) used to become live HTML in its shadow root. An untrusted
  definition's `Element` with a name that is not a plain tag name becomes an empty `div`.

- **An action id a response handed out is remembered per caller** (Java strict mode): the confirm
  of a dialog only an admin could open is no longer callable by everybody once one admin opened it.
  Kept for eight hours.

- `nested-form-action-<field>` with no method part answers 403 instead of a server error; a 403
  inside a drawer save is not turned into the drawer's error banner.

- A composed `rowRoute` (`people/${row.id}`) percent-encodes each value on the web too, and
  `/\host` counts as another site in `rowRoute`, documents and Redwood's leave-the-mount rule.

- The desktop app no longer migrates a pre-per-UI refresh token to whatever issuer the manifest names
  now (it is deleted: one more sign-in), and forgets a refresh token the provider answers
  `invalid_grant` to.

- The mobile `ota` job publishes only for a published release, never for a manual re-run of an
  older tag (which would have downgraded every phone).

- A route's `fixedParams` now also win on the PROXIED REST leg (they were applied only when
  hydrating the view model), and only a `${secret.X}` may choose a proxied url's origin — any other
  expression (`String(state.x)`, `state['x']`, a bare name) is refused (Java, .NET, Python).

- Helidon MP: the streamed actions, MCP and YAML mounts see the roles and scopes of Helidon
  security's subject; an app authenticating with a JAX-RS filter at `@Priority(AUTHENTICATION)`
  requires a login there (`mateu.helidon.authentication-required=false` opts out) and a streamed
  action carrying credentials is handed to Jersey, where the filter's identity applies.

- .NET/Python inline YAML partials as source before applying access keys and `${i18n}`: a section
  guarded by `eyesOnly:` inside a partial reached every caller.

### Fixed (behaviour — final independent review)

- Constraints inside an `@Inline` nested form are validated with the page, by the client and by
  the server's re-check (they were checked by neither).

- .NET/Python: the structure hash no longer includes the page's values or random nested ids, and a
  proxied rows fetch is answered by the source its id names (a listing next to a live board).

- React Native: REST source templates evaluate `String(x)`, `Number(x)`, `encodeURIComponent(x)`
  (encoded once), `Math.*` and string/list methods, and send a money value's amount — demo-starwars
  searches sent nothing on the phone. RN now runs the source-template corpus.

- `?sort=name:asc` / `desc` is read by the server (it failed the search) and by Redwood (it was
  dropped), like Vaadin.

- Kanban: a move the server REFUSED (a handler that threw answers an error message) puts the card
  back on Vaadin, React Native and IntelliJ, and only a failure of the move itself does; a live board
  reads its source again after a server-side move. IntelliJ reads a proxied call's
  `_restfetchError` (a failed delete said "Deleted").

- Vaadin: the window title no longer follows a form opened in a drawer or a dialog.

### Documentation

- Corrected: the drawer error banner text, the proxied-leg expression subset, Redwood's rich text
  and header expressions, the structure cache, Kanban failures and live re-reads, `rowRoute`
  escaping, YAML `HorizontalLayout` spacing, the OTA job, read-only editable views, strict mode per
  caller, and `mateu.helidon.authentication-required` (now in the configuration table, with the
  custom JAX-RS filter case).

## [3.0-beta.41] — 2026-11-02

### Fixed

- **Redwood: a field with `@Label("")` shows no label.** Its label fell back to the raw field id
  whenever it was empty (a `warnings` field read "warnings"); the id is now used only when the wire
  sends no label at all.

- **Redwood: a `List<Row>` field's row dialog draws the row's multi-selects and nested lists.** The
  dialog ("Edit block", Prev/Next) skipped every list-typed field of the row, so a
  `@Stereotype(multiSelect) List<String>` whose options come from the row's `OptionsSupplier` (a
  block's audience: departments, hotels, job titles) and a nested `List<Child>` (a quick-links
  block's `List<Link>`) could not be edited at all. A multiple choice is now an `oj-select-many`
  (an `oj-checkboxset` for `checkbox` / `choice`) with the options the server sends inline; a nested
  list is a small table of the child's fields with add / remove / move up / move down, edited on the
  client — its rows live in the row's draft and travel with the row on Save, and the form's Save
  persists them. The end of a date range edited in the dialog is folded back into its field (it was
  kept under `<field>#from` / `#to`). Still not edited in the dialog: a list with neither options
  nor columns (a `List<Integer>`), and a nested child's own non-simple fields (selects, dates,
  nested lists — its cells are text inputs, a number or a switch only when the column's inline editor
  type says so).

## [3.0-beta.40] — 2026-11-02

### Fixed

- **Vaadin: the breadcrumb from a record back to its crud list shows the list.** It changed the URL
  but left the record on screen, because the reload of the list's route got a state-only answer
  (#1021).

## [3.0-beta.39] — 2026-11-02

### Fixed

- **A plain `Listing` embedded in a menu or a drawer keeps its Export buttons** (Java): the exporters
  were not consulted outside a page mapping, so `csvExportable()` advertised the action but no button
  was sent (#1019).

- **Redwood: a comment's avatar can be initials or an emoji**; only a URL is fetched as an image
  (#1019).

## [3.0-beta.38] — 2026-11-02

### Added

- **`OrgChart` in focus** (`@Experimental`; Java, YAML, .NET, Python). `display: focus` shows one
  node at a time — its chain of managers above, its reports below — and picking one moves the focus
  there, client-side; `focus` names the node it opens on. Redwood draws it with Spectra's
  `oj-sp-hierarchy-viewer`; Vaadin, React Native and IntelliJ draw their own. `tree` stays the
  default (#1016).

## [3.0-beta.37] — 2026-11-02

### Fixed

- **An editor's `@Button` (and a `@ViewToolbarButton`) updates its crud page however the crud is
  hosted** (Java). The answer aimed at an id derived from the component that sent the action
  (`"ux_" + initiator − "_app" + "_cs_edit"` / `"_cs_view"`), which only names the page when the crud
  is its app's home. As a menu entry of another app the app sends it, the answer — right values,
  right message — went to `ux_ux_root_…_App_cs_edit`, which does not exist, and the form never
  changed. A crud's routed `view` / `edit` / `new` page now carries its own id and route in its state
  (`_pageId`, `_pageRoute`; internal, left out of `CrudFormState`), which every bubbled action sends
  back, and the answer goes there. The edit / creation form is also re-rendered in place rather than
  only re-stated, so what the editor computes from its values (a preview, a `Callable<Component>`
  field, a button's visibility) follows them — same page, still in edit mode — and, when the action
  changed a value, the form is marked dirty: leaving it asks first, as after typing.

## [3.0-beta.36] — 2026-11-01

### Added

- **A crud's edit and creation forms render the editor's own `@Button`s** (Java). They sit under the
  form — in the drawer's bottom row, before Cancel/Save — and are the actions that only make sense
  while editing (insert a medium into the text, translate it, refresh a preview). Like save, they
  bubble to the crud with the form's values (`action-on-editor-<method>` /
  `action-on-creation-form-<method>`): the method runs on the editor rebuilt from them, and an answer
  of `this`, nothing, messages or `List.of(this, Message…)` updates the form in place — still in edit
  mode, Save still saving what the action produced. Hidden (`VisibilitySupplier`, `@Hidden`,
  `@Audience`) and unauthorised buttons are left out, and an id naming no `@Button` of the form is
  refused (403). They used to be dropped: the form showed only Cancel/Save, and an editor method
  invoked on its own answered a bare page of the editor without them.

### Fixed

- **Vaadin: date pickers format and parse in the user's locale.** `vaadin-date-picker`,
  `vaadin-date-time-picker`, `vcf-date-range-picker` and the grid's inline date editors used
  Vaadin's en-US default (M/D/YYYY): in a Spanish browser "15/2/2027" read as month 15, the field
  silently kept no value while still showing the text, and the server rejected the form as if the
  date were missing. The locale is the UI's (`<html lang>`, from `AppDto.locale`, else the
  browser's); order, separator and padding come from `Intl.DateTimeFormat`, typing accepts 1–2
  digit day/month, 2- or 4-digit year and ISO `yyyy-mm-dd`, an impossible date (month 14,
  31 February) leaves the field marked invalid, and month/weekday names, the first day of the week
  and the calendar's buttons follow the locale too.

- **A `List<Row>` field's row editor honours the row's `VisibilitySupplier`.** The editor ("Edit" and
  "+") was built from the row CLASS, so `isHidden` was never asked and every field of every row type
  showed (a quick-links block offered its HTML, item, section, limit and media fields). It is now built
  on the row instance with that row's values, re-built for the neighbour on Prev/Next, and re-built
  while editing when a field the visibility depends on changes: each enum/boolean field of the row is
  probed, and the ones that change what `isHidden` hides get an OnValueChange trigger that answers
  `<field>_refresh-detail` (a background read, Vaadin and Redwood). Visibility hanging on a free-text
  field is evaluated when the editor opens.

- **Vaadin: a wide row grid keeps "Edit" in view** — the per-row Edit column (and the details toggle)
  is frozen to the end by the renderer instead of sitting past the horizontal scroll (no wire change).

### Fixed (security and parity — Fable review)

- **Screen readers no longer hear a stale message over a newer one (Vaadin + Redwood).** Repeating a
  message (two failed saves in a row) clears the live region and puts the text back 60 ms later; a
  different message announced in between was then overwritten by the old one. A newer announcement
  now cancels the pending repeat (`libs/mateu` `announcer.ts`, Redwood `poc/a11y.mjs`). This was also
  the intermittent Redwood suite failure: a test waited a fixed 80 ms for the previous test's repeat.

- **Live reload reaches the desktop and phone apps.** Only the browser followed a development
  server's live-reload events, so a YAML edit or a HotSwap re-rendered the web tab while the screen
  opened from the IDE in the Mateu desktop app or on the phone stayed stale (the docs said the desktop
  app re-rendered). A backend in development mode now names its event stream in the hub manifest
  (`devEvents`, Java/.NET/Python; absent outside development mode), and the IntelliJ renderer
  (`live/LiveReload.kt`) and the React Native app (`core/liveReload.ts`) follow it while a UI is open,
  re-rendering on a YAML edit, an IDE reload or a restart. The meaning of each event is a shared
  corpus, `conformance/client/live-reload.json`, run by the web, React Native and IntelliJ suites.

### Documentation

- Desktop installers are built on CI only; their build never uses `File.deleteRecursively()` (CLAUDE.md, CONTRIBUTING.md) (#1007).

- The museums conservation board is the reference example of `orderField` (#1008).

## [3.0-beta.35] — 2026-11-01

### Added

- **Kanban `orderField`**: a live board keeps the manual order of its cards (each move sends `_toOrder`, the midpoint between its new neighbours); shared corpus run by Vaadin, Redwood, React Native and IntelliJ (#1001).

### Changed

- .NET and Python proxies evaluate the same source-template subset as Java (shared corpus) and their validators warn `proxy_unsafe_template`; two .NET parity fixes (`String(-0)`, compact `JSON.stringify`) (#1001).

### Fixed

- React Native and IntelliJ: JSON-escaped `body:` values; the window title follows a YAML record's data (#1001).

- Redwood: staying after a refused back/forward restores the history; pages with no declared width take their type's default (dashboards/collections full width) (#1001).

- Web master-detail listings stack on phones (#1001).

- Desktop installer build: never deletes through a symlink — the macOS dmg stage could delete /Applications when built locally (#1000).

## [3.0-beta.34] — 2026-11-01

### Added

- **Redwood: an editable `richText` is Spectra's rich text editor.** `oj-sp-input-rich-text-2` (CKEditor 5)
  from the same Oracle CDN, with headings, bold/italic/underline, lists, links, a horizontal rule,
  the source view and undo/redo — instead of Mateu's small contenteditable editor, which stays as the
  fallback when the CDN does not load. No picture upload: CKEditor would inline it as base64 in the
  value. Same contract as before: the value is HTML (a legacy Quill Delta opens converted), sanitised
  by the same allowlist, and it is committed when the editor is left, before a click on Save runs.

### Fixed

- **A deep link to a record whose id has a dot opens it.** `/people/ana.perez` or `/releases/1.2` on a
  reload or a shared link was a 404: any dot made a path a file. Now a path is a file only when its last
  segment ends in a web asset's extension (`SpaFallback.isAsset`), on every adapter and in every
  generated index controller.

## [3.0-beta.33] — 2026-11-01

### Security

- **A CRUD's writes are refused if forced, not only undrawn** (Java, .NET, Python): `@ReadOnly`,
  `@NotCreatable`/`@NotEditable`/`@NotDeletable`, `canCreate/canEdit/canDelete()` and `display()`
  toggles (`off`/`disabled`) now answer 403 to a crafted `create`/`save`/`update-row`/`delete`.

- **Strict action mode no longer reads the class's string literals**: an unmarked method is accepted
  when the view's declarations name it or a response to the view emitted its id (a dialog's confirm,
  an undo, a served row's `ColumnAction`). A handler named only by a literal now needs `@Action`.

- `nested-form-action-<field>-<method>` must name a field, and its validated buttons are re-checked.

- A failed save in an edit drawer shows the error boundary's text (generic + reference), not the
  raw exception message (Java, .NET, Python).

- A proxied REST source's headers and body template never reach the client (app catalogue,
  responses, `manifest.json`); `__restfetch__` refuses a source that is not `proxy: true`.

- Helidon MP: the SSE, MCP and YAML-mount routes (outside Jersey) see Helidon security's caller and
  refuse anonymous calls when the app requires a login; Quarkus `/mateu/mcp` runs after HTTP security.

- Bulk-delete ids reach the store as the crud's id type; a save never adopts a client `@Version`
  ahead of the stored one, and a version column is not inline-editable.

### Added

- **Desktop app: one sign-in per UI.** Switching UIs in the desktop hub no longer drops the session
  of the one you leave: each UI keeps its own (keyed by address + identity provider + client), Sign
  out is per UI, removing a UI deletes its stored tokens. An earlier single stored token moves to its
  UI once. Verified end to end against Keycloak (device flow, refresh, two realms).

- **Kanban boards move: drag and drop, and a Move menu.** A `Kanban` with a `moveActionId` lets
  its cards be dragged to another column or reordered within one (a line shows where it lands); each
  card also has a Move menu (`⋯`: up, down, to another column) for the keyboard, screen readers, phones
  and the IntelliJ plugin. The card moves at once and goes back if the action fails; the action gets
  the card's item plus `_cardId`, `_fromColumnId`, `_toColumnId` and `_toIndex`. A board can also be
  **live**: `rowsSource` + `columnField` + a `card` template (`${row.x}`) + `cardColors` + `cardRoute`
  draw the cards from a REST source, read again after each move — so a YAML page with a `restAction`
  move needs no Java. A REST action now reads its call parameters over the state on both legs
  (browser and proxied). Java, .NET, Python; Vaadin, Redwood, React Native, IntelliJ.

- **Live run ▸ Desktop opens the UI in the Mateu desktop app, a separate IntelliJ.** It used to repoint
  the developer's own IDE and open its tool window. The IDE now hands the installed desktop app
  `mateu://add?u=http://localhost:<port>` (macOS: by bundle id, since the phone app claims the scheme
  too); without it, a notification offers the download or the old way. The desktop app accepts plain
  http for this machine only (hub-links corpus option `allowLoopbackHttp`). VS Code: setting
  `mateu.liveRun.openIn` + *Mateu: Open Running App in the Desktop App*.

- **A `mateu://` link that STARTS the desktop app now works.** The platform took the URL as the whole
  command line and never opened the workspace the launcher passes: the app sat on IntelliJ's welcome
  screen and answered "This Mateu app does not add UIs from links". It now opens its bundled workspace
  first.

- **The hub apps check whether they can render a UI, by themselves.** The UI manifest now carries the
  server's Mateu release (`mateuVersion`, beside `wireVersion`; Java, .NET and Python, omitted on a
  development build). When a UI is added, opened or its manifest refreshed, the phone and desktop apps
  compare it with their own wire and release (`conformance/client/app-compat.json`): another wire
  major, or `minAppVersion` above the phone app → not added or opened, **Update Mateu** offered; a
  newer minor or release → opens with a note. **Update Mateu** installs an over-the-air update when
  there is one, else opens the store (or, for the GitHub APK, the releases page); on the desktop it
  checks the update feed at once. Each release now publishes the phone app over the air when the
  repository has `EXPO_TOKEN`.

- `uploadableImage`: "Use a URL" beside Upload (Vaadin, Redwood; IntelliJ shows a URL value as an image) (#991).

- A failed REST call shows the service's message (`message`/`error`/`detail`/RFC 7807, as text) instead of "Request failed (HTTP 400)", on the direct and the proxied leg, in every renderer and backend (#991).

### Changed

- **Vaadin: listings, boards and dashboards use the full width.** Every page sat in the server's
  default 900px column whatever width it resolved to; that column is now only a FIXED page's (a
  form's reading measure), and full/edge pages take their width. The width rules: full-bleed content
  (gantt, planning board, kanban, BPMN, map, foldout) → edge-to-edge, but full width on a form page;
  collection and dashboard pages → full width; form/process/landing → fixed. A YAML listing page
  served with route seeds is a collection (it went out as a form page).

- **A YAML `HorizontalLayout` with no `spacing:` is spaced** on the Java backend and in static bundles,
  as it already was on .NET and Python — an image beside a form no longer touches it.

### Fixed

- **Vaadin: an edge page's header keeps its gutter** (a templated foldout's title, back arrow and
  actions touched the viewport edges), and a YAML page filling a template no longer draws its window
  title ("13") above its own header.

- **Vaadin: a listing's header wraps on a phone** — the actions go below the title instead of
  squeezing it to "Laun…".

- **Desktop sign-in failed against a client that requires PKCE.** A client set up for the phone app
  (Keycloak "PKCE Method: S256") refused the desktop's device request with "Missing parameter:
  code_challenge_method". The device flow now sends a PKCE challenge (and its verifier on the token poll).

- **Phone app: no way to sign out of a UI with bottom tabs.** "Sign out" lived only in the app shell's
  drawer; a UI whose shell has tabs (or no menu) had none. The hub's top bar now offers it while signed in.

- **Back returns to the previous page, sort or filters of a listing** (Vaadin and Redwood). Each
  change the user makes is now a history entry (`pushState`); it used to replace the URL, so Back
  left the listing. A hand-typed `?sort=name:asc` is read as `ascending` instead of failing.

- **The browser tab of a YAML record page shows the record's name** (Vaadin), not the route's id
  ("28" → "Voyager 1"): the window title follows the page title once its `data:` arrives, and the
  screen reader hears it once. Redwood header texts now evaluate expressions (`${state.a ?? ''}`,
  `${data.x}`) like the web.

- **A server `NavigateTo` no longer raises the browser's "Leave site?" prompt** on a form with
  unsaved changes; staying after a refused Forward no longer scrambles the history; React Native and
  the IntelliJ plugin ask before every leave action (`cancel-new`, `back`…), not only three.

- **Redwood: a listing whose rows open nothing shows no hand cursor.** Every table row invited a click;
  now only a row that opens its route, its record or its detail does (`mateu-rows-open`).

- Redwood: a listing nested in a page selects rows and its toolbar acts on them; the list refreshes after a write without a 403 (#991).

- Redwood: header texts interpolate expressions (`${state.x ?? 'y'}`, ternaries, `data.x`) (#992).

- Desktop installers: the Windows setup builds again — per-file LZMA instead of one solid block that crashed makensis (#990).

- Flaky tests fixed: the tab-session test bus, the .NET micro-frontend remote deadline (#989, #998).

### Fixed (security and parity — Fable review)

- **A `type: Partial`'s access keys and `${i18n.…}` are applied on the server**, like the same
  content written inline. A section guarded by `eyesOnly:` used to reach every caller once it lived
  in a partial, and its texts stayed raw.

- **A bundle never ships a definition that depends on who asks.** A hybrid bundle wrote access-guarded
  definitions raw into `manifest.json` and the browser expanded them for everybody; now they are not
  shipped, and the resolver refuses to expand a route with `access:` or a definition with access keys.

- **One route-parameter order everywhere: `fixed > client state > path > query > defaults`.** The .NET
  and Python servers ranked the path over the client state, let a null erase a default and ignored the
  URL query; static bundles (web, Redwood, React Native) dropped the query too.

- **A proxied REST source sends what the browser would.** The server now evaluates the expression
  subset sources use (`${(state.page ?? 0) * 20}`, conditionals, `?.`, `String`/`Number`) instead of
  sending it empty, and a list value is `a,b` on every leg (Java sent `[a, b]`, Python `['a', 'b']`,
  Redwood `["a","b"]`). The validator flags a template the server cannot evaluate
  (`proxy_unsafe_template`). Pinned by `conformance/client/source-templates.json`.

### Documentation

- Docs audit applied: generated component list (CI-checked), `MasterDetailView`/`@DetailPart`, parity rows, C#/Python server options, `layout:` in samples (#983).

## [3.0-beta.32] — 2026-11-01

### Added

- **A `rowRoute` can be a URL: the row opens it in a new tab.** A row whose items have no page in the
  app (a gallery's photographs, a document in another system) can point at one elsewhere:
  `rowRoute: ${row.imageLarge}` or `https://example.com/docs/${row.id}`. A route that starts with a
  scheme or `//` leaves the app — a new tab on the web renderers, the browser on React Native and in
  the IntelliJ plugin — and only http(s)/mailto/tel are opened. A one-placeholder template takes its
  value unescaped (Redwood escaped it as a path segment). Vaadin, Redwood, React Native, IntelliJ.

### Fixed

- Redwood: a new screen no longer inherits the previous one's state — a listing reached from a record searched with that record's fields and came back empty or with one row (#974).

- Redwood: a RouteLink route is read against the screen's state (`missions/${state.id}/edit`) (#974).

- Redwood: a docked panel with no toggle action (a YAML `DockedPanel`) stays closed when closed (#977).

- Vaadin: a revisited record page keeps the data it loaded itself (the detail went blank) (#976).

- A YAML page filling a template takes the template's page type — a collection detail no longer switches from full to fixed width when a record is selected (#978).

- Desktop app: release builds go through the IntelliJ layout-index helper; a failing Windows setup now says why (#973).

## [3.0-beta.31] — 2026-11-01

### Fixed

- **Redwood: a `Listing` in a foldout panel is drawn, with its rows.** On a `FoldoutPage` (an exhibition's
  works and loans) the listing's rows were loaded but the panel drew nothing: a panel's content was read
  without the page around it, so the listing was not known to sit in a templated page's slot. A foldout
  panel is such a slot now.

## [3.0-beta.30] — 2026-10-31

### Fixed

- **A source url no longer encodes an explicit `encodeURIComponent(…)` twice.** Since Mateu encodes
  every value where it lands in a url, `search=${encodeURIComponent(state.searchText)}` sent
  `Sample%2520Return` and a multi-select `Painting%252CPhotograph`, so every search with a space and
  every multi-valued filter matched nothing (demo-starwars wraps every value this way, so its live
  filters were broken). An expression that is exactly one `encodeURIComponent(x)` call now means
  `${x}`: encoded once, a list joined with commas as JavaScript does. The same in Vaadin, Redwood and
  the Java, .NET and Python proxies, which now also resolve a fallback (`${state.page ?? 0}`) and a
  nested path.

- **A money value interpolates as its amount.** A `dataType: money` value is `{value, currency,
  locale}`; `${state.v}` landed as `[object Object]` in the browser and as `{value=12500000,
  currency=EUR, …}` on the proxy, so a proxied write answered 400. `${state.v}` is now the amount and
  `${state.v.currency}` the currency, on every leg. Vaadin's money input also starts an empty amount
  in the field's declared `currency` attribute (EUR when none), as Redwood already did.

- **A `Navigate` step resolves its placeholders.** `route: launch-sites/${state._markerId}` navigated
  to the literal text; the route is now interpolated (encoded like a url) against the page's state
  with the action's parameters on top, so a map marker can open its record. Vaadin and Redwood.

- **YAML anchors and aliases are resolved in specs files.** Jackson's YAML parser read `*api` as the
  string `"api"`, so `museum-artworks: *api` in an environment re-pointed nothing while the log still
  counted it. The Java specs loader now resolves aliases and merge keys (`<<: *base`), as Python's
  does; .NET resolved aliases but not merge keys, and now does both.

- **Vaadin: `${state.x}` in a banner, a MetricCard, an EntityHeader, an Anchor and an Avatar's image.**
  The components that draw their texts straight from their metadata never interpolated them: a YAML
  record page (`title: ${state.name}` on a route with `data:`) showed the raw template in the Welcome /
  MultimediaContentPage banner (title, subtitle, overline), in a `MetricCard`, a `Stat`, an
  `EntityHeader` left in the body and an `Anchor`, and an `Avatar` requested `image: ${state.thumbnail}`
  literally (a 404). They interpolate now, like everything else (`interpolateFields`). Redwood already
  did, except a MetricCard's and a Stat's value and an EntityHeader's metric label: those too.

- **Vaadin: a select whose options have numeric values shows its value.** `vaadin-select` and
  `vaadin-combo-box` match values as strings, so an option source giving ids (`{value: 25}`) never
  matched the field's `25` and the control stayed blank. The control gets the values as strings and a
  pick is written back as the option's own value (`25`, not `"25"`); the same for a checkbox group's
  list of ids.

- **Vaadin: a `combobox` and a `multiSelect` read their `optionsSource`.** Only `select` fetched a REST
  source; a single or multi-valued combobox and a multi-select (checkbox group) listed nothing. The
  fetch is shared by every stereotype that offers options (Redwood already loaded them for any field).

- **An editable `image` field can be changed.** In an editable form the `image` stereotype drew only
  the image, full size, with no input. It is now the URL input with a contained preview that follows
  the value; read-only it stays the image. Redwood offered a file upload for it (that is
  `uploadableImage`): now the same URL input and preview.

- **A tree listing over a REST source keeps its children.** A `gridLayout: tree` Listing whose
  `rowsSource` is a REST source projected each fetched row onto its declared columns, so `children`
  (not a column) was dropped and only the roots showed; the workaround, a `children` column, painted
  `[object Object]`. The row projection now carries the tree's `children` through, level by level
  (read through the source's `fields` map, so `fields: {children: subComponents}` points it at
  another response field), on the direct and the proxied leg. Vaadin draws the hierarchy in its tree
  grid; Redwood, which drew the roots as a flat table, now draws every level flattened under its
  parent with the first column indented (always expanded — no expand/collapse toggle yet).

- **A `Partial` inside a wizard step renders.** The partials of a `GuidedProcessPage` step were never
  expanded: the steps are records of slots, not components, so the expander stepped over them and
  the step drew nothing (`No mapper renders io.mateu.uidl.data.Partial`). A template's list of parts
  is now walked like the template itself.

- **Redwood: a `Listing` inside a templated page stays where it is.** On a page that declares a
  `template:` (general overview, multimedia content, welcome, collection detail…) the first `Listing`
  anywhere was taken for the page's own listing and hoisted out of its slot: a general overview was
  drawn twice (the listing on top — its search box and its band, a second header — the page below it;
  a foldout page the same), a multimedia page's gallery went to the top with
  a search bar — and, the listing owning the page, its sections fell back to the generic form, so the
  section's `Image` was not drawn and a read-only `html` field showed its raw markup —, and a welcome's
  featured cards and a collection detail's nested listing were not drawn at all. Such a listing is now
  content of its slot: it loads its first page from its `rowsSource` on opening (the record's state
  interpolated) and is drawn in place, as picture cards (`gridLayout: cards`) or a table, a row with a
  `rowRoute` opening its record. Only a hero search's results, a data management page's table and a
  collection detail's list slot remain the page's listing.

- **Redwood: a section's first heading is kept.** A `Text` with `container: h2` opening a section was
  taken for the section's title and dropped; only a heading that IS the title is now left out.

- **Redwood: a `dateRange` form field is drawn**, as two date inputs (from, to) whose edits keep the
  field's `{from, to}` value. It was not drawn at all.

- **Redwood: an `Image` honours its `style` and `cssClasses`** (a `max-width: 220px` portrait was drawn
  as wide as its column).

- **Redwood: no more `ojtabbar.js` 404 on every page.** The page imported `oj-tab-bar` from
  `ojs/ojtabbar`, which JET does not ship; it lives in `ojs/ojnavigationlist`.

- **A page opened again is loaded once, not twice.** A route drawn from the client structure cache
  (any return visit) was replaced by the server's identical structure as soon as it answered: the
  structure hash counted the random ids of the nested components that name none (a YAML page's
  texts, cards…), so it changed on every request and the server never answered state-only. The page
  re-mounted — it flickered — and ran its OnLoad, its record fetch, a second time. The hash leaves
  those instance ids out; and the web shells keep the predicted structure when the answer is the same
  one (a static bundle has no hash at all), taking only its state and data.

- **Vaadin: no search box a listing cannot search.** A listing over a source that takes no text and
  with no filters still drew the search bar — a box without an input that took no typing (the works
  and loans of an exhibition's foldout panels). It draws none.

- **Redwood: the page does not jump to its top before the next one opens.** Following a link halfway
  down a page scrolled it to the top at the click, and only then did the new screen arrive. It goes
  to the top when the old screen is hidden or the new one is in place, whichever comes first.

## [3.0-beta.29] — 2026-10-31

### Fixed

- Redwood: every navigation names the browser tab (federated screens kept the previous title); an empty listing speaks the chrome language (#952).

- Redwood: a page foldout owns its header as Toolkit 26C draws it (back → go-to-parent, actions on the overview panel); pinned foldout panels without a gap; listing actions that need rows are disabled until a row is checked (#956).

## [3.0-beta.28] — 2026-10-31

### Changed

- Redwood page templates as the Toolkit 26C draws them: item overview keeps the page width; a lone tab draws no bar; read-only fields stacked (label above value) in the item overview and collection detail; collection detail content on Spectra's own inset; a declared `FoldoutPage` owns its header (back → go-to-parent, actions on the overview panel) (#947).

- Star Wars demo: edit/new pages put Cancel + the primary action in the header; record pages show read-only details in up to 3 columns (#947).

## [3.0-beta.27] — 2026-10-31

### Added

- **Micro frontends resolved in the server** (`MicroFrontend.resolve = SERVER`, `timeoutMs`): the host asks the remote while building the view and embeds its fragments; timeout/error degrades to the client. Remotes, identity, correlation id, fragment cache and resolution listeners behind interfaces (`io.mateu.uidl.remote`). Java, .NET and Python; every renderer paints the embedded answer. `@Experimental`.

- **`@ContentSlot(key, fallback, timeoutMs, description, degradeToClient)`**: content resolved server-side against a content service (`/content-slots/{key}`), fallback on empty/error/timeout; keys checked at compile time and listed in `META-INF/mateu/content-slots.json` (new artifact `mateu-annotation-processor-slots`). Contract: docs `components/content-slot`.

- Remote-decided fragment cache (`@CacheableFragment`, `FragmentCachePolicySupplier`, per-audience keys, `notModified`).

- Demo `demo/demo-microfrontends` (:8623).

### Fixed

- Dev live-reload no longer loses a change made right after connecting; parity tests no longer depend on test order.

## [3.0-beta.26] — 2026-10-31

### Fixed

- **A menu entry named like its group goes below it.** A `@Menu` field named like the menu that holds
  it (`users` inside a `users` section, the natural spelling of a users CRUD) got the group's own path,
  `/users` instead of `/users/users`, since `3.0-alpha.425` routed an entry "already under its group"
  once: equal to the group was taken for under it. Its screen was never reached (the route landed on
  the group's index) and, since every route of the group starts with it, it was selected on all of
  them. Strictly under, now, in Java, .NET and Python; and the server compares an entry's path below
  its group when it marks it selected.

- **Redwood: an empty single select is empty.** JET's `oj-select-one` paints its first option when the
  value is null and it has no placeholder, and only the generic form's copy had one: in every other
  form surface (host, drawer, dialog, wizard, island, listing…) an unset select looked filled in with
  its first option while the form held nothing. Every copy now carries the placeholder (the atoms
  template, expanded by `make-html.mjs`); a test pins it.

## [3.0-beta.25] — 2026-10-30

### Added

- Page templates in YAML: `WelcomePage`, `DashboardLandingPage`, `GeneralOverviewPage`, `CollectionDetailPage`, `FoldoutPage`, `MultimediaContentPage`, `AdvancedCreateEditPage`, `GuidedProcessPage`, `DataManagementPage`, `HeroSearchPage` — drawn with Spectra's templates on Redwood (#939). Star Wars demo: one page per template.

- Figma library of every template and component + the figma-to-yaml converter (#940).

### Fixed

- Vaadin: no flash of the previous screen on navigation (#941).

## [3.0-beta.24] — 2026-10-30

### Changed

- Redwood: the item overview page as in Redwood's examples — the template owns the page (edge to edge, no content card), compact tab bar, the overview body stacked (label above value), sections in the main slot with Spectra's `oj-sp-section` header (#937).

- Star Wars demo: record pages fill the main slot with sections (#935).

## [3.0-beta.23] — 2026-10-30

### Added

- **Page templates in YAML** — `template:` on a `type: Form`: a page fills one of Redwood's page templates (fields and slots named as Spectra names them) or is free. First template: `ItemOverviewPage` (avatar/photo, body/footer slots, the form's content as the main slot). Redwood paints Spectra's `oj-sp-item-overview-page` (with its own edit action); the other renderers draw Mateu's version. Not yet in the .NET/Python YAML builders.

- Web: `Image` interpolates `src`/`alt` against the page state.

- IDEs: the Item Overview page template writes `template:`.

### Changed

- Redwood: no longer overrides the item overview template's look (forced `light` display mode and panel surface removed).

- Star Wars demo: the record pages use the Item overview template.

## [3.0-beta.22] — 2026-10-29

Redwood listings over a REST source search, filter and page again; RouteLink buttons navigate; the
mobile app goes Material 3, adds a UI from any page address and opens a UI it knows at once.

### Fixed

- **Redwood: a REST source url evaluates its expressions.** Each `${…}` of a `rowsSource` url is an
  expression (`state.page ?? 0`, `state.sort?.[0]?.fieldId`, `encodeURIComponent(…)`), as the web
  renderer evaluates it; Redwood read it as a dotted path, so it came out empty and the listing's
  search, filters, sort and pager did nothing. The evaluator gained the pure global functions a url
  needs (`encodeURIComponent` and friends, `parseInt`, `String`/`Number`/`Boolean`).
- **Redwood: a Button whose actionable is a RouteLink navigates** in a listing toolbar and in a record
  page header (primary, back, secondary). It ran its `actionId` — only the label's echo — and strict
  mode answered 403 "You're not allowed to do this". Header labels are interpolated
  (`Back to ${state.name}`).
- **Listings over a REST source keep the fields a column reads beside its own** — a primary cell's
  `leadingPath` (picture) and `captionPath`, a `tooltipPath` — on the web, Redwood and React Native;
  a row mapped to the column ids alone dropped them. React Native's list row draws the picture and
  the caption.
- **Visual editor:** on the mount board, a welcome page no longer swallows the sections the shell also
  leads to into its own band.

### Mobile app

- **Material 3 hub** (React Native Paper): top app bars, the list with round avatars, a "+" FAB that
  opens a bottom sheet (Scan a QR code / Type an address), the open UI's bar in its colour.
- **Add a UI from the address of any of its pages** — a browser's own "QR code for this page", a
  pasted page url: the app asks for the manifest from the full path upwards and opens the screen.
- **Opening fast:** a UI opened before opens with its cached manifest (refreshed in the background),
  a static bundle kept on disk and revalidated with its ETag, and its last screens painted while the
  fresh ones load — never for a UI that signs in. Icons cached on disk. `[Mateu timing]` logs.
- **EAS build:** `.easignore` patterns take no trailing `/` (eas-cli matches bare folder paths); the
  shared library sources the bundler watches are kept.

### Docs and demos

- Static UI: reads static, writes through a same-origin backend that holds the API key.
- Mobile app: adding from a page address; opening fast. Figma: generating and publishing the library.
- Public Star Wars demos: starwars.ec1.mateu.io (Vaadin) and starwars-rw.ec1.mateu.io (static Redwood).

## [3.0-beta.21] — 2026-10-29

On Redwood, a Welcome's hero image is drawn again, as the banner's texture (as on redwood.oracle.com).

### Fixed

- **Redwood: a Welcome's `heroImage()` is drawn again.** Since the welcome became Spectra's
  `oj-sp-welcome-page`, the image went to the banner with an empty `illustration-foreground` (which
  Spectra counts as one) and full stretch, so nothing was drawn: a blank band, white text on white.
  It is now the banner's texture, as on redwood.oracle.com — `illustration-background`, no
  foreground, no stretch — drawn in the band's right half and clipped to it, and made absolute
  (Spectra resolves it inside its CDN stylesheet). A texture shaped like Oracle's (about 864×250,
  the shapes on the right) fills the slot.
- **Redwood: no line under the global header.** The collapsed subheader kept a 1px transparent
  border, a line of page background above a welcome banner.

## [3.0-beta.20] — 2026-10-27

On Redwood, a crud refreshes its listing after an action as the server asks — keeping its query — and a crud toolbar button can show a LongTask's progress dialog.

### Fixed

- **Redwood: a `RunAction` the server answers with runs.** A crud that refreshes its listing after an
  action (`UICommand.runAction("search")`, `CrudActionResult.withActionToRun`) got its `search`
  collected and never run, so the listing stayed as it was; now it runs after the answer, after the
  bus events' triggers, as on Vaadin.
- **Redwood: a listing refreshed after an action keeps its query.** The `search` a crud runs after an
  action (a RunAction, or the refresh after a save in its drawer) went back to page 1 with only the
  host state, dropping the search text, the filter chips and the sort; it now re-runs the listing's
  own query — same text, chips, sort and page.
- **Redwood: a crud toolbar button declared `@Action(sse = true)` goes through `/sse`.** Only the
  page wrapper's actions were noted as SSE when the route loaded; a `@ListToolbarButton` comes in
  the crud's tree, so it went out as a plain sync and its `LongTask` never showed its progress dialog.

## [3.0-beta.19] — 2026-10-27

A Redwood page that polls its status refreshes when it should, and only repaints what changed.

### Fixed

- **Redwood: a periodic refresh reads its trigger's condition.** An `OnLoad`/`OnSuccess` poll with
  a condition (`state.status.type != 'SUCCESS'`: poll while a process runs) now stops once the
  condition no longer holds, as on Vaadin; it kept polling a finished process.
- **Redwood: a screen a crud opens in place arms its own polling.** A record opened from its listing
  (and the listing again, coming back) goes through the crud's route flip, which never started or
  stopped the periodic refresh: a running process opened from the list never refreshed, and back on
  the list the record's `refresh` went on going out to the crud («refresh not supported by …»).
- **Redwood: an answer that changes nothing repaints nothing.** After every action the page
  variables were all assigned again — some twice on the way — and every table got a new data
  provider, so a status poll re-stamped the whole page every round (~700 DOM nodes, focus and
  scroll lost). Now the page is assigned once, only what differs, and unchanged rows keep their
  provider.

## [3.0-beta.18] — 2026-10-27

A server-sent navigation now navigates on Redwood too.

### Fixed

- **Redwood: a `navigation-requested` `DispatchEvent` from the server navigates**, as it does on
  Vaadin. It went to the event bus, where nothing listens for it, and the page stayed where it was —
  e.g. EventConductor forms' «Back to list» and «Complete» on a task page (#905).
- **Redwood: other server-sent `DispatchEvent`s reach the bus with their `payload`** as the detail;
  subscribers got `null`.

## [3.0-beta.17] — 2026-10-26

Composed page templates read the same header pieces as a normal page, and the docs gain a
one-question decision tree for choosing a page template.

### Added

- **Header pieces on the composed archetypes.** `Dashboard`, `Welcome`, `ItemOverview`, `Foldout`,
  `DataManagement`, `GanttPage`, `HeroSearch`, `SmartSearchPage` and the `@AutoPage` pages now pick
  up what a reflected page puts in its header: `@Subtitle`, `@Overline`, `@Timestamp`, `@KPI`,
  `@BadgeInHeader`, `@Avatar`, `@Banner`, `PeerNavigationSupplier` and `RecordSwitcherSupplier`.
  An archetype that declares none of them renders exactly as before. Java, .NET and Python. On
  Redwood the dashboard landing page shows the subtitle; the other Spectra templates do not draw
  these pieces yet.
- **Opt-in Cancel and primary action on `DataManagement` and `GanttPage`.** A `cancel` `@Toolbar`
  method plus one `@Toolbar(buttonStyle = primary)` method go to the page header; on Redwood they
  become the data-management page's own Cancel and primary buttons, which stayed hidden before.
- **Docs: choosing a page template.** A decision tree (what is the user doing → family →
  template), the questions that settle the close calls between templates, and a table of what goes
  in the page header.

### Changed

- **`Welcome.heroTitle()` and `heroSubtitle()` fall back to the page's `@Title`/`TitleSupplier`
  and `@Subtitle`/`SubtitleSupplier`** (they returned null). An override still wins. Same in .NET
  and Python.
- **A composed archetype with `@Toolbar`/`@Button` methods is now titled** like the view, unless its
  tree already names itself (a hero, an entity header, a title text). It used to be wrapped with no
  title, which also hid the Vaadin composed heading.

## [3.0-beta.16] — 2026-10-26

The Vaadin shell follows Redwood's own guidelines for the brand accent and the page widths, and
IntelliJ opens a Mateu UI on any renderer from one run configuration.

### Added

- **IntelliJ: one run configuration, every renderer.** A **Mateu App** run configuration starts the
  project's UI in development mode and opens it on the web, in the IDE's Mateu tool window (desktop),
  in the Mateu app on an Android emulator or iOS simulator, or on a phone through a QR code; Debug
  attaches the JVM debugger. YAML-only projects run with `mateu-bundle:dev`. **Run | Open Mateu App
  In…** opens the running app on another target without restarting it. .NET and Python projects
  come later.

### Changed

- **Vaadin page widths follow Redwood's "Page resolutions and margins".** Fixed width caps the
  content at 1392px (was 1408px), so from a 1440px screen the margin is (width − 1392) / 2. Full
  width keeps a 24px margin up to 1440px, then grows it with the screen up to 96px (reached at
  1584px) and lets the content grow from there (it was 24px at every width). The Redwood renderer
  keeps the 1408px it measured on the Spectra shell, which places its floating chrome with it.

- **The Vaadin shell follows Redwood's cobranding rules for the brand accent.** Redwood removes its
  colour strip as soon as an app brings its own brand and puts the accent on the Section dash, so
  `@App(accentColor)` no longer draws an accent strip (under page headers, on top of listings or at
  the foot of the welcome hero). It now colours the Section dash, a short rule under every section
  title (the primary colour when no accent is declared). `@App(accentStrip)`,
  `@App(accentStripSeed)` and `io.mateu.core.infra.AccentStrip` are deprecated for removal and have
  no effect; `AppDto.accentStrip`/`generatedAccentStrip` are no longer sent.

## [3.0-beta.15] — 2026-10-26

### Added

- **`mvn mateu-bundle:dev` — a static UI with live reload.** The bundle plugin's new `dev` goal
  builds the bundle exactly as `mateu-bundle:bundle` does (same configuration, `mateu.bundle.mock`
  included), serves it on http://localhost:3000 with the SPA fallback (JDK only, no Node), and
  rebuilds it on every change under the resource directories, reloading the open pages
  (`-Dmateu.dev.liveReload=false` to refresh by hand). A rebuild that fails — a YAML error, a
  `staticOnly` violation — is logged and the last good bundle keeps being served.
  `-Dmateu.dev.port` (a busy port moves to the next free one), `-Dmateu.dev.host`. The `static`
  starter, its `AGENTS.md` and the docs use it.
- **Every Mateu UI is an installable app (PWA).** Chrome and Edge offer "Install app" on the
  desktop (its own window and icon), phones add it to the home screen, and the shell opens offline.
  Every served page (the five Java adapters, YAML mounts, .NET, Python) links a web app manifest
  and registers a service worker, both under `<baseUrl>/mateu/v3/pwa/`; a static bundle ships
  `pwa/manifest.webmanifest` and `mateu-sw.js`, and opens offline with its screens. The manifest's
  name, colour and icon are derived exactly like the mobile app's (`mateu.mobile.*` > `@MobileApp` >
  the app shell); Mateu's own 192/512 px and maskable icons always follow the declared one. The
  worker is network first (never hides a new deploy), versioned per build, and never caches the
  Mateu API or REST-source data. On by default: `mateu.pwa.enabled=false` / `MATEU_PWA_ENABLED`
  (.NET also `MateuOptions.Pwa`), `-Dmateu.bundle.pwa=false` for a bundle; always off in
  development mode and under `mateu-bundle:dev`. Turned off, the worker's URL answers a worker that
  unregisters itself. See [Install as a desktop or phone app](https://mateu.io/deploy/install-as-app/).

- **The same static UI on a phone.** The React Native renderer (the Mateu app) opens a static
  bundle — a YAML-only project with no backend — natively: the hub accepts its URL (QR, link, typed
  address), and every screen is answered on the device from `manifest.json` by the web's own
  resolver and client-side expander (now a platform-neutral module of `libs/mateu`,
  `bundleResolver.ts`), whatever web renderer the project uses; sources are called from the device
  (sample data in a mock build), listings filter/search/sort/page and `restAction`s write as on the
  web. `mateu-bundle:bundle` writes the UI manifest the app reads (`mateu/v3/manifest`, with
  `"bundle": "manifest.json"`); `mateu-bundle:dev` prints the simulator/emulator URLs and, with
  `-Dmateu.dev.host=0.0.0.0`, the LAN URL and a terminal QR code (`-Dmateu.dev.expoUrl`,
  `-Dmateu.dev.qr`). RN also honours a `restAction`'s `successRoute` now.

### Changed

- **Listings size their columns sensibly when none of them declares a width.** This applies to both
  renderers, Vaadin and Redwood. Identifiers, numbers, amounts, dates, booleans, statuses, enums and
  row actions fit their content and don't grow. Text columns share the rest of the width, each in
  proportion to its `weight` (default 1). The table fills the width, and it scrolls horizontally
  rather than squeezing the columns. Before, Redwood's own sizing could give an `Id` holding
  "P-001" 200px, and Vaadin gave every column the same share. A declared `width` or `flexGrow`
  still wins.
  On Redwood the listing table now uses `oj-table` `layout="fixed"`, where a long text is cut with
  an ellipsis. The full text shows on hover.
- **A Redwood welcome hero keeps the same look on every visit.** Without a declared tone, the hero's
  background and illustration were drawn at random each time the page was entered; they are now
  chosen from the page's identity — its class, or its route for a YAML page (served or from a
  static bundle) — so a page always looks the same, while different welcome pages still vary. A
  declared `heroTone()` / `@WelcomeBanner(tone)` / `tone:` still wins.

### Fixed

- **Vaadin: money columns line up on the right.** A YAML listing expanded in the browser
  (`specsOnly`) carried no `align` for a `stereotype: money` column, so Price sat on the left;
  `columnAlign` now also reads the stereotype (as the server's column mapper does) and normalizes a
  declared alignment (`end`/`right`, `center`, `start`/`left`).

## [3.0-beta.13] — 2026-10-24

Version skew handled end to end (a redeployment and a stale screen are told to the user, every
renderer names itself), Oracle's CDN from your own mirror, Spectra wherever it fits on Redwood, a
one-column default for short forms, unsaved changes asked about in drawers, and a Material Design
React Native app.

### Added

- **The React Native renderer looks like a Material app.** Material Design 3 through React Native
  Paper (MIT): top app bar, navigation drawer, Material buttons, outlined fields, cards, segmented
  tabs, dialogs, bottom sheets, snackbars and FABs; listing status columns are chips coloured by
  their tone; dark mode follows the device (or `@App(themeToggle)`) and the primary colour is the
  app's `@App(accentColor)`. A CRUD listing's `New` is an extended FAB ("+ New") above the
  pagination bar; on a phone (< 600dp) every form section is one column and a RAIL wizard's step
  rail collapses to "Step 2 of 4 · Title" above the form.
- **Version skew is handled, not just tolerated.** For distributed setups where teams release on
  their own schedules and tabs stay open across deployments:
  - every response of Mateu's API carries **`X-Mateu-Build`**, a fingerprint of the deployed UI
    (Mateu version + the bytecode of the exposed view models + `specs/ui`), the same on every
    replica of a release; `mateu.build-id` / `MATEU_BUILD_ID` replaces it with your own (a CI build
    number). Java (all five adapters), .NET and Python. Exposed through CORS;
  - every renderer (Vaadin, Redwood, React Native, IntelliJ) notices a redeployment and offers
    *"This app has been updated. Reload to use the latest version."*, and tells a screen that went
    stale apart from a permission refusal: a removed action or a renamed `@UI` class from an old tab
    now says *"This screen has changed since you opened it. Reload to continue."* instead of
    *"You are not allowed to do this."*;
  - every renderer names itself in **`X-Mateu-Renderer`** (`<name>/<version> wire/<major>.<minor>`);
    the server logs one WARN per renderer of another wire major;
  - the indexer annotation processor records its Mateu version in `ui-registrations`, and the host
    logs one WARN per in-process UI module built against another Mateu minor;
  - `e2e/version-skew-probe.mjs` restarts a real app with another build and asserts what the user
    sees (Vaadin and Redwood).

- **Redwood: Oracle's CDN from your own mirror.** `mateu.oracle-cdn.url` (`MATEU_ORACLE_CDN_URL`;
  .NET `MateuOptions.OracleCdnUrl`, Python `add_mateu(oracle_cdn_url=…)`, `-Dmateu.oracle-cdn.url`
  for a static bundle) points the Redwood renderer at a mirror of `https://static.oracle.com/cdn`
  your organisation hosts — if its agreement with Oracle allows it (JET is UPL; Spectra, the VB
  runtime and the gallery are not redistributable without it). Mateu still ships nothing of
  Oracle's. The served page is rewritten, and Oracle's own files (JET's bundle config, Spectra's
  loaders) are redirected as RequireJS resolves them: a screen loads with zero requests to
  `static.oracle.com`. `e2e/oracle-cdn-mirror-probe.mjs` checks it and lists the trees to mirror.

- **`CalendarPage` jumps to any date**: the new `goCalendarToDate` action (`_date`, an ISO date)
  moves the displayed period to the one holding it — Java, .NET (`ICalendarPage.GoToDate`, a default
  interface method) and Python (`go_calendar_to_date`). The Redwood renderer's Spectra calendar runs it
  from its title date picker, only against a backend that advertises it.

- **A welcome hero can carry an overline** — the short line above its title ("Good morning",
  "Sales"): `Welcome.heroOverline()`, `@WelcomeBanner(overline = …)` and `HeroSection.overline`
  (wire `HeroSectionDto.overline`; `@Experimental`). .NET `HeroOverline` / `[WelcomeBanner(Overline)]`
  / `HeroSection.Overline`, Python `hero_overline()` / `@welcome_banner(overline=…)` /
  `HeroSection(overline=…)`. Redwood binds it to Spectra's `overlineText` on `oj-sp-welcome-page`
  (and paints it above a content hero's title); Vaadin, React Native and IntelliJ draw it small and
  muted above the title.

### Changed

- **Redwood dashboards keep the geometry they declare.** Spectra's `oj-sp-dashboard-grid` (up to five
  panels) lays the panels out itself and ignores `@Panel(colSpan, rowSpan)` and `columns()`, so it is
  now used only when the dashboard declares none of them; a panel spanning more than one column or
  row, or a fixed `columns()`, keeps Mateu's grid with the declared columns and spans. That grid
  now really gives each panel its width (it painted every panel as one narrow cell, spans ignored).

- **A small form is one column.** A form that declares no column count lays out in ONE column when
  it has up to 6 visible fields and in TWO from 7 on (it was always 2), counted over the whole form
  — every section shares the result — and over the fields that render as form fields (not
  `@Hidden`, `@KPI`, `@BadgeInHeader`, `@Timestamp`, `@AppContext`, `@Aside`, `@Menu`,
  `@Composition`, `@Version` or component-holder fields; a grid counts as one; permission-gated
  fields count, so one class has one layout). Each wizard step is its own form. Declarations win:
  `@FormLayout(columns = N)` (whose default is now `0` = unset), `@Section(columns = N)` and
  `@Zones` (which keeps 2). **To keep the old look on a small form, add `@FormLayout(columns = 2)`**
  (.NET `[FormLayout(Columns = 2)]`, Python `@form_layout(columns=2)` — the three servers apply the
  same rule, pinned by the new `form-columns` conformance case). Labels-aside still needs a
  DECLARED single column, so an inferred one keeps its labels on top. See
  [how many columns](https://mateu.io/java-ui-definition/forms/#how-many-columns).

### Fixed

- **A CRUD create/edit drawer no longer drops unsaved edits silently on the Vaadin renderer.** The
  drawer's form (`editInDrawer()`, or an `Editable` listing without `Navigable`) is dirty-tracked
  like the routed editor (`confirmOnNavigationIfDirty`, Java + .NET capability forms; Python
  already did), and closing a dialog or drawer by hand — Cancel, ✕, Esc, a click outside, the
  record arrows — with unsaved edits asks "Discard your changes?" first, as Redwood does through
  its drawer template's unsaved-changes banner. The question is scoped to that overlay (a dirty
  page behind is neither asked about nor cleaned); a server `closeModal` after a save never asks,
  and a refused save keeps the drawer dirty.
- **Redwood: leaving a screen with a create/edit drawer open.** Redwood now scopes unsaved changes
  per overlay as the web does: an edit in a drawer marks the DRAWER (its form's
  `confirmOnNavigationIfDirty` is read from the overlay's content — before, drawer edits were
  never tracked), so the browser's Back, a menu entry, a link or a `NavigateTo` asks once when the
  page or an open overlay holds unsaved changes; staying keeps the drawer and what was typed (a
  Back gets its address back, pushed so the next Back still stays in the app), leaving discards
  them. Any navigation now closes the open drawers and dialogs — they used to stay, orphaned,
  over the new page.
- **Redwood: the item overview shows the page's title.** Spectra's item overview page has no title
  of its own; the page's title (`@Title`, or an `EntityHeader`'s) is now the `itemTitle` of its
  overview panel, instead of whatever heading the key panel started with.
- **Redwood: readable gantt bar labels.** A task's label is drawn inside its bar, in white, only
  when the bar is mostly done (≥ 75%); otherwise it goes beside the bar in dark ink — white on
  the light, unfilled part of the bar could not be read.

### Documentation

- New page *Serving Oracle's CDN from your own mirror* (Serve & deploy).
- New page *Versions across teams and deployments* (Serve & deploy): what happens when a screen
  changes under an open tab, when the renderer is upgraded and when teams release independently,
  and the rules that keep it working. The wire specification documents the two transport headers.

## [3.0-beta.12] — 2026-10-24

Fixes from trying a static YAML project on Redwood: a listing's filters stay in its search header in
the visual editor and Play, a node can be dragged to a new place on the Redwood canvas, and the YAML
starters' home page says it is a landing page.

### Fixed

- **Redwood: a YAML listing's filters stay in its search header.** In the visual editor's Redwood
  canvas and Play (and for a read-only listing the server sends as a bare Crud), a `type: Listing`
  with `filters:` painted each filter a second time as a loose form field under the grid — the page
  arrives with no `pageType`, so it was taken for a form and the Crud's filter FormFields became its
  fields. The generic form now leaves a listing's filters out; they are the smart filters of the
  list header only (offered in the search box's dropdown, and applied as chips that filter the rows,
  sample rows included).
- **Visual editor: a node can be dragged to a new place on the Redwood canvas.** Pressing on a
  component painted in the Redwood frame and dragging it never started a move (only the palette's
  drags worked): the press happened inside the iframe, where the editor never sees it — and the
  frame's own guard cancelled `pointerdown`, which suppresses `mousedown` altogether. The frame now
  relays the press, the moves and the release by message (`press` / `pointer`, in its viewport; the
  editor translates them), so the canvas runs the same move drag as on Vaadin — ghost, drop line,
  drop zone, `node-moved` — same-origin (IntelliJ) and cross-origin (VS Code) alike. A press that
  does not travel is still a click that selects, and the click ending a drag selects nothing.
- **YAML starters: the home page declares `pageType: landing`.** The `yaml` and `static` starters'
  `home.yaml` (and the `mateu-yaml` skill's example) now say what their page is, like their
  `products.yaml` already declares `pageType: collection` — the YAML twin of `@PageTemplate` (a
  Java Welcome page resolves to `landing`). The generator's cases pin both.

## [3.0-beta.11] — 2026-10-23

Redwood, the Redwood way: a record's create/edit page is Spectra's transactional page (its header,
its sections, its anchor navigator), section actions and tabs follow Spectra, Redwood's loader while
the app loads — and every Redwood page template is documented in Mateu terms, with screenshots.

### Documentation

- **Redwood page templates, the Mateu way.** Every Redwood template guide (Advanced create and edit,
  Collection detail, Guided process, Dashboard landing, Welcome, Foldout, General and Item overview,
  General / Bottom / Create-and-edit drawers, Data management, Gantt page) now has its Mateu
  counterpart: when to use it, anatomy, responsive behaviour, what you can configure — each element
  with the Mateu piece that gives it and whether Redwood paints it — a working example, screenshots
  of Mateu on the Redwood renderer, and its known gaps. New page *Redwood page templates* groups them
  as Redwood does (overview, detail, transactional). The element-by-element reviews live in
  `design/redwood-templates/`. `demo-redwood-showcase` gained the Advanced create and edit (both
  variants), General / Bottom drawer, Data management and Gantt page demos.

### Changed

- **Redwood: a record's create/edit page is Spectra's transactional page.** Following Redwood's
  Advanced Create & Edit template, with Spectra's own components:
  - the page header of a page that cancels beside a primary action (a crud's editor or creation
    form) is `oj-sp-header-create-edit` — its Cancel and primary action, the record's badge and
    contextual info, sticky on scroll;
  - every titled `@Section` is `oj-sp-section` — its title with the accent marker, no white card,
    the fields on the page, the title sticky while its section scrolls;
  - the sections index (`@Toc`) is drawn as Spectra's vertical anchor navigator (its markup,
    styles and keyboard; a "Sections" button with a popup on medium and small screens). It starts
    under the page header and sticks under it; it used to sit beside the header.
- **Redwood: a section's actions are Spectra's.** `@Section(editAction | addAction, viewMoreAction)`
  is `oj-sp-section`'s own primary action (edit, else add) and its «View more» link — in the rich
  content and in a plain form alike (the generic form's sections are `oj-sp-section` too now). A
  section declaring both edit and add keeps the add as one of its own buttons. Demo: `demo-vb`
  › Section actions. Sections laid out in columns (an `@Aside` form, a crud's `@Zones`) keep
  their Spectra header too.
- **Redwood: content tabs look like Redwood's.** A form's tab strip shows the tabs at their own
  width from the start, over a full-width divider line (JET `oj-tab-bar` `layout="condense"` +
  `oj-divider-bottom`); they used to spread over the whole width with no line.
- **Redwood: a Dashboard with the default `columns()` keeps each tile's width.** The KPI band takes
  the whole row and a panel its `colSpan`; they were all squeezed into one narrow cell.
- **Redwood: the sections index steps aside for a detail slot.** A page with an `@Aside` panel
  never shows the `@Toc` index on Redwood — the template's rule: the anchor navigator and the detail
  slot exclude each other.
- **Redwood: Redwood's loader while the app loads.** The page shows Redwood's large progress circle
  while Oracle's CDN downloads (it was blank) and while a new screen loads (it was a skeleton).

## [3.0-beta.10] — 2026-10-23

Redwood: the tables on a record's edit page (a form's `List<Row>` fields) are editable.

### Fixed

- **Redwood: a table on a record's edit page is editable.** A `List<Row>` field of a form edits its
  rows in a dialog — "+ Add" below the table, Edit / Remove per row — whatever its form position.
  Only `@DetailFormCustomisation(position = modal…)` used to count, and the default position is
  `right`, so a plain list on an edit page came out as a read-only table. Demo: `demo-vb`
  › Purchase orders.

## [3.0-beta.9] — 2026-10-23

The visual editor's palette drag works on the Redwood canvas, and the Mateu AI skills install in Codex and Antigravity CLI too.

### Added

- **Mateu's AI skills for Codex and Antigravity CLI.** The eight skills of the Claude Code plugin
  now install in Codex from the repository marketplace (`.agents/plugins/marketplace.json` +
  `.codex-plugin/plugin.json`, sharing the same skills directory) and in Antigravity CLI from a
  bundle generated by `scripts/package-antigravity-plugin.mjs`; consistency checks and tests run in
  CI. Docs: *Build UIs with AI*. PR #861 (thanks, @alejbormeg).

### Changed

- **The IDE plugins follow the framework's version.** The framework's release now publishes the
  IntelliJ plugin as `3.0-beta.9` and the VS Code extension as `2.99.9` (the VS Code Marketplace only
  takes numeric, ever-growing versions: betas stay below `3.0.0`, and from the GA on every version
  is the framework's own); there are no separate `plugins-v*` releases any more (the last was 0.2.17).

### Fixed

- **Visual editor: dragging from the palette onto the Redwood canvas shows where the component lands.**
  The canvas could not see inside the Redwood iframe, so a drop had no insertion line and always
  landed at the end of the page. It now reads the painted nodes' boxes from the frame (directly
  when same-origin, as in IntelliJ; through a new `measure`/`layout` message otherwise, as in
  VS Code — that leg needs the Redwood jar rebuilt), deriving a box for containers Redwood does
  not stamp. On every canvas a ghost follows the pointer and the target container is highlighted
  next to the insertion line.

## [3.0-beta.8] — 2026-10-20

Fixes and small features found while building a multi-service workshop (Quarkus, Spring Boot 4, Micronaut and a static YAML shell, Redwood renderer): a CRUD record page can show its own content (`DetailContentSupplier`), authored routes under a CRUD get its navigation automatically, shared CRUD instances no longer leak routing state between requests, Quarkus needs no `@Unremovable` and reloads the browser in dev, and a long list of Redwood rendering fixes. Upgrade recommended.

### Added

- **A CRUD's record page can show its own content** (`DetailContentSupplier`). The view class (for an
  `AutoCrud<T>`, `T`) implements `Component detailContent(HttpRequest)` and its `/{id}` page shows
  that component — e.g. an `ItemOverview` with the key information beside tabs — instead of the
  read-only form. The header (title, subtitle, `Status` badges, KPIs) and the toolbar stay the
  CRUD's, the editor and the creation form keep their forms although they are the same class, an
  `ItemOverview` (any `ComponentTreeSupplier`) is expanded in place so its buttons reach the CRUD
  (`edit`, `cancel-view`, `action-on-view-<method>`), and `null` keeps the form. An editable view's
  view mode honours it too. It replaces overriding `resolveInternalRoute` and copying the
  `PageView`. Python `DetailContentSupplier.detail_content()`, .NET `IDetailContentSupplier.DetailContent()`
  on the crud record page (title + Back to list/Edit kept). (Java, .NET, Python)
- **`PageView.toBuilder()`**: copy a page with one thing changed instead of calling its 29-argument
  constructor. (Java)

- **Quarkus: live reload works under `quarkus:dev` out of the box.** `mateu-quarkus` now ships
  `%dev.mateu.dev=true` among its configuration defaults, so Mateu's development mode (specs read
  from the source tree and watched, the open tab re-rendered after a recompile) is on in Quarkus's
  dev profile only — never in the packaged application or the tests. Override it with
  `%dev.mateu.dev=false`. (Java)

- **A page that overrides a CRUD's sub-screen gets the CRUD's navigation.** When an authored route
  (`routes.yaml`, a `RouteEntrySupplier`) binds `<crud>/:id`, `<crud>/:id/edit` or `<crud>/new` to
  your own view model, Mateu adds what the built-in screen has: **Back to list** and **Edit** on the
  record page (Edit only when the CRUD can edit), **Cancel** on the editor and the creation page —
  labelled by the CRUD's hooks (`backToListLabel()`, `editLabel()`, `cancelLabel()`), with its
  action ids (`cancel-view`, `edit`, `cancel-edit`, `cancel-new`) and navigating where the built-in
  ones would. A button or method of the page with that id wins; `@NoCrudNavigation` on the view
  model opts out. The CRUD is found from the route (a class it resolves to, or the `@Menu` field the
  path reaches from an app). (Java)
- **A page that builds its own tree shows its toolbar.** A routed `ItemOverview` (any
  `ComponentTreeSupplier`) ignored its `@Toolbar` / `@Button` methods: nothing was rendered. Its
  tree now goes inside a page carrying them (a tree that is already a page gets them added), and they
  run on the view like a normal page's; a view with none renders exactly as before. (Java)

### Changed

- **A `RemoteMenu` with a label groups its entries in every menu variant.** When the remote answers
  with several top-level entries and the shell declared the section's label, they now go into a
  submenu named (and iconed, and placed by its path) as the shell named it — `HAMBURGER_SECTIONS`
  already made it a section; `MENU_ON_TOP` and the others spliced the entries flat next to the
  shell's own, with their raw routes, and dropped the label. Without a declared label nothing
  changes. Routes, deep links and reloads still reach the remote by route. And when the shell and a
  remote, or two remotes, claim the same route, the browser console now warns once naming the route
  and both sources, instead of one silently shadowing the other. (Vaadin, Redwood)

### Fixed

- **Cancel (and the other leave actions) ask before dropping unsaved changes.** A dirty editor
  already asked when the user left it through the menu, the browser's back button or a reload, but
  its own **Cancel** ran straight away and the edits were lost. Now the actions the server treats as
  leaving the screen — `cancel`, `cancel-…` (the CRUD's `cancel-edit`/`cancel-new`/`cancel-create`/
  `cancel-view`), `back` and `backToList` — ask the same "unsaved changes" question first; "stay"
  sends nothing. A business action that merely starts with `cancel` (`cancelBooking`) is not one,
  and neither is a wizard's Back (or any wizard step action): it moves between steps of the same
  screen and keeps what was typed, so it never asks; the wizard's Cancel does. Nor does the
  optimistic-lock conflict dialog's **Reload** (it runs `cancel-edit`): the user already chose
  there to drop their changes.
  Redwood now follows Vaadin's single rule for unsaved changes: an edit marks the screen dirty only
  when the form that owns the field asks before it is left (`@ConfirmOnNavigationIfDirty`, CRUD
  create/edit views), in every edit path (page forms, forms painted as page content, drawers and
  dialogs by their own form, islands). Before, any edit on any Redwood form counted — a filter or
  search box too — while a CRUD form painted as page content never did, so its menu, back and
  reload did not ask. (Vaadin, Redwood)

- **Micronaut: dates go out as ISO-8601 strings.** The JSON mappers the adapter installs in place of
  Micronaut's (`MateuMicronautJsonMapper`, `MateuMicronautJacksonDatabindMapper`) left Jackson's
  `WRITE_DATES_AS_TIMESTAMPS` on, so a `LocalDate` in component data (grid rows…) was written as
  `[2025,12,19]` and shown as "2025,12,19". They now write `"2025-12-19"`, like the other adapters.
  (Java)
- **Quarkus: views reached only by Mateu keep their injected services.** ArC removed, as unused beans,
  the view classes Mateu reaches by reflection (an `AutoCrud` annotated `@Dependent`…) and the
  services only they inject; Mateu then created the view with `new` and its `@Inject` fields stayed
  `null` ("An unexpected error occurred" on the first action that used one). `mateu-quarkus` now
  defaults `quarkus.arc.remove-unused-beans=fwk` (its `META-INF/microprofile-config.properties`; the
  application's own setting wins): application beans are kept, unused framework beans are still
  removed. `@Unremovable` is no longer needed. (Java)
- **Spring Boot devtools: views get their beans.** With `spring-boot-devtools` on the classpath a
  view's `@Autowired` fields stayed `null` and `@Lookup` suppliers that are `@Component`s failed with
  "Cannot instantiate …". Mateu loaded the classes it reaches by name with its own classloader, which
  under devtools loads a second copy of the app's classes next to the RestartClassLoader's — no bean
  is an instance of those. Classes are now loaded from the thread context classloader first. (Java)
- **A view reached through a `@Menu` field gets its injected services.** The menu path created the
  target with its bare constructor, so a view that builds its content right away (a `Dashboard`, any
  `ComponentTreeSupplier`) found its `@Autowired`/`@Inject` fields `null`. It is now created through
  the instance factory, like every other view (bean if there is one, else a new instance with its
  injection points filled). (Java)
- **Live reload after a restart inside the JVM.** The dev event stream's boot id was a constant of
  Mateu's jar, which Quarkus dev mode and Spring Boot devtools do not reload: after their restart
  the browser reconnected, saw the same boot id and did not re-render. Each application start now
  gets a new one (`DevEndpoint.bootId()`). (Java)
- **Quarkus dev mode: editing Java re-renders the open browser.** Quarkus only looks for changed
  code when a request arrives, and the open live-reload stream is not one. With `mateu.dev=true`,
  `mateu-quarkus` now asks it to scan for changes once a second while a browser is watching
  (a `HotReplacementSetup`; dev mode only). (Java)
- **`TodoList`, `CalendarPage`, `CollectionDetail` and `GeneralOverview` no longer send the request
  to the client.** Their private `currentRequest` field travelled in the component state (base url,
  caller's remote address) and failed to come back (`WARN Hydrater: Could not hydrate field
  'currentRequest'`). It is `transient` now, and the state serializers skip transient fields in
  their nested-object pass too (Jackson already did). (Java)
- **No more `"nombre": "xxxx"` in every row of every list.** A leftover debug line in the wizard
  state serializer (used for every form's state) planted it next to `_rowNumber`. (Java)
- **A list of components is not an editable grid field.** A `List<Badge>` (a `Foldout`'s header
  badges) or `List<Component>` field registered the twelve row-editing actions (`estado_add`,
  `estado_create`, …) of a list of records. (Java, .NET, Python)
- **A `Drawer` or `Dialog` keeps its declared id on the wire.** `Drawer.builder().id("x")` went out
  with the component id `"fieldId"` (only the metadata carried `x`), so Redwood could not tell that
  an overlay re-sent while open was the same one and stacked a second drawer instead of refreshing
  it. Without an id the filler `"fieldId"` stays. (Java; .NET and Python already sent the id)
- **A CRUD view's `@ViewToolbarButton` that answers with a message refreshes the record.** A button
  that changed the record in the store and returned `Message.success(...)` left the view on the old
  values (workaround was `UICommand.navigateTo("/<crud>/<id>")`). A message-only answer now also
  sends the record reloaded from the store; any other answer is used as it is. (Java; the .NET and
  Python ports do not dispatch view-toolbar methods)
- **A subclass of a `Foldout`, `ItemOverview`, `Dashboard` or `Welcome` keeps what its parent
  declares.** They read only the concrete class's own fields (and the Foldout only its own
  `@Title`), so subclassing a page to mount it elsewhere or to add a panel gave an empty page. They
  now walk the class hierarchy, parent fields first. (Java; .NET and Python already did)
- **`@Email`, `@Positive`, `@PositiveOrZero`, `@Negative`, `@NegativeOrZero`, `@DecimalMin` and
  `@DecimalMax` are checked like `@Pattern` and `@Min`/`@Max`:** they travel to the client as
  validations and the server re-checks them before a validated action. They were ignored on both
  sides (`pepe` went through an `@Email` field). Messages are the validator's own, in the request's
  language. `@Past`/`@Future` are still not mapped. (Java; the .NET and Python ports have their own
  constraint markers and do not have these yet)
- **An enum that overrides `toString()` works in selects and filters.** Its options carried the
  `toString()` as the value, while the state and the server use the constant name: a filter on it
  was silently ignored and a form select showed nothing selected. The value is the constant name;
  the `toString()` stays the label (after `@Label`). (Java)
- **A `@Menu` submenu called like the app's mount opens its pages.** With `@UI("/biblioteca")` and
  `@Menu MenuBiblioteca biblioteca`, a menu click, a deep link or a reload of
  `/biblioteca/biblioteca/catalogo` answered the app again: the content load (route
  `/biblioteca/catalogo`, typed with the app) took the `/biblioteca` prefix for the app's own mount.
  Inside its mount the app is at `""`, so that prefix is the menu entry; and a route that repeats
  the segment (`/biblioteca/biblioteca/...`) is now read relative to the mount. (Java; the .NET and
  Python ports use absolute routes and never had the second spelling)
- **A wizard step's `@Toolbar` buttons run.** They were drawn under the step's form, but the
  wizard's dispatcher never called them. They now run on the step as typed (not validated), and the
  wizard shows the same step again with what they changed; a returned `Message` shows over it.
  (Java)

- **The archetypes' own texts go through the app's `Translator`.** `CalendarPage` (Today,
  + Create, Month/Week/Day/List), `TodoList` and `CollectionDetail`/`GeneralOverview` (empty
  states, the "N items" counter) wrote fixed English. They are built-in texts now (`BuiltInTexts`),
  like the wizard's and the CRUD's; `BuiltInTexts` also translates a text built lazily, with no
  request at hand (a `Callable<Component>` field), through the app's translator. (Java)

- **A CRUD registered as a shared bean no longer leaks one request's routing into the next.** An
  `AutoCrud` that the container shares (a Spring singleton, a Quarkus `@ApplicationScoped` bean
  behind its client proxy) kept the route of an earlier request in the instance, so "New" pushed
  `/app/students/students/new` and saving landed on a url that did not reload; concurrent users
  raced on the same fields, and behind a proxy the request's state was written into the proxy's
  fields while the methods ran on the real instance. Mateu now detects a shared view-model bean (two
  lookups return the same object; decided once per class) and builds a fresh instance per request
  — constructor and `@Inject`/`@Autowired` fields from the container, `@PostConstruct` run — with a
  one-time warning; container interceptors do not apply to it. The docs no longer say a CRUD with
  only `final` services may be a singleton. (Java)

- **`HttpRequest.getClickedRow(Class)` also reads a row opened from a listing.** The renderers send
  an opened row (a row click, `view`) as the action's own parameters, one per column, not under
  `_clickedRow`; `getClickedRow` answered `null` and the handler hit a NullPointerException
  (workaround was `getParameters(Row.class)`). Without `_clickedRow` it now builds the row from the
  parameters named like the row's fields (internal `_…` ones left out), and still answers `null`
  when there are none. The same fallback fills an action method's row parameter in the Python and
  .NET ports. (Java, .NET, Python)

- **Guided process: the finished screen is titled like the wizard's result step.** The step
  indicators leave the result step out (it is no step of the process), so Redwood's guided process
  invented an English "Completed" step for it and counted it ("4 | 4" for three steps). The wire's
  `ProgressSteps` now carries `resultTitle` — the result step's `@Label` (Python/.NET: its step
  title) — Redwood uses it (a translated "Completed" when an older server sends none) and hides the
  template's counter on that screen. The Python and .NET wizards, which listed a completion
  wizard's result step as one more bullet (.NET marked it done, so Redwood added "Completed" after
  it), now leave it out like Java and count only the real steps in the rail. (Java, .NET, Python,
  Redwood)

- **The archetypes have the request before they build their tree.** `CalendarPage`, `TodoList`,
  `CollectionDetail` and `GeneralOverview` build it in a `Callable<Component>` field, which Mateu
  invokes while mapping the page (and while checking an action is on it), but they learnt the
  request only afterwards, from `triggers(...)`: on a first render `events(...)`, `rows(...)`,
  `switcherOptions(...)` got `null`, and their built-in texts ("Today", "All caught up!"…) were
  translated with no request, ignoring the browser's language (`messages_es.properties`). Mateu now
  hands the request over as soon as it has the instance (created and hydrated, about to be mapped,
  about to be checked). (Java)

- **Collection Detail counts "1 item", not "1 items".** The default `listLabel(count)` uses the
  built-in text `item` for one result and `items` otherwise (both through the app's `Translator`).
  (Java, .NET, Python)

- **A CRUD whose record page an authored route overrides opens its rows again.** With
  `<crud>/:id` (or `:id/edit`, `new`) bound to your own view model in `routes.yaml` or a
  `RouteEntrySupplier`, clicking a row of the CRUD's list answered 403 ("you are not allowed to do
  this"): Mateu moved the crud's `view` action to the record's route and ran it on YOUR view model,
  which knows no such action. The crud's `view`, `edit` and `new` now navigate there: your view
  model is loaded at the sub-route and the url is pushed, as for the built-in screens. (Java)
- **Redwood: `gridLayout = cards` listings are a grid of cards.** The Redwood renderer always drew
  a table (which also clipped columns on a phone); a listing that declares cards — or
  `listingType(card)` — now gets a responsive grid of `oj-action-card`s (one column on a phone),
  like the web renderer's: the image column, the title (identifier column, else the first), status
  badges beside it, the `@Line(2+)` columns under it, the other columns as label/value pairs and
  the row actions as buttons. A card's click opens the row like a table row (`view`,
  `@RowRoute`, `@Details`), with a checkbox per card when row selection is enabled.

- **Redwood: the Foldout honours its navigation, orientation, Edit, badges and panel icons.** The
  server sent them and Redwood drew none. `navigationHeader()` now fills oj-sp-foldout-layout's own
  header (the go-to-parent link labelled `parentLabel`, the previous/next arrows), each control
  running its action id; `overviewEditActionId()` is the overview panel's pencil; the foldout's
  `List<Badge>` badges head the overview; `@Panel(icon)` shows in the panel's corner; and
  `orientation(horizontal)` puts the overview across the top with the panels below it (vertical,
  the default, keeps it as the first column). `FoldoutNavigation.title` is still not drawn: the
  layout's header has no place for it.

- **Redwood: `Text.style` shows, and a `HorizontalLayout` in the content is a row.** The Text
  atom only used its size class, and a HorizontalLayout's children were stacked like a vertical
  one (a panel's title and its close button, one under the other). A Text now carries its `style`,
  filtered like an Element's HTML style (presentation properties only, no `url()`/`expression()`;
  the filter now also keeps `flex`/`align-*`/`justify-*`), with a declared weight or size winning
  over Redwood's `!important` typography classes; a HorizontalLayout of texts, buttons, badges,
  links and icons is drawn as one row that wraps on a phone, with its own style. A layout of
  buttons only keeps the button bar, and one holding anything else (a grid, a form…) is still
  stacked.

- **Redwood: the message band's close button closes the notice.** The band's keys came from a
  counter typed as a string with no default, so the first notice had no id and every later one was
  `"NaN"`: closing removed nothing and an error stayed on screen for good. The counter is now a
  number and each notice gets its own text key, the one `spClose` hands back.
- **Redwood: a header badge takes its colour from the state.** A `Status` field's badge travels as
  `text: ${state.x.message}`, `color: ${state.x.type}`; the label was resolved but the colour was
  read as the literal template, so the chip was always grey. The colour is now resolved like the text.
- **Redwood: only the EntityHeader that heads the page goes up to the screen header.** The first
  `EntityHeader` found anywhere in the tree was lifted, so a collection's detail (next to its list),
  a task card under a planning chart or one inside a drawer emptied its panel and retitled the page
  with the selected item. Now only one that is the page's first content is lifted (a Java
  `EntityHeader` field leading the form, a foldout's summary); drawers and dialogs are not searched.
- **Redwood: reloading or closing the tab with unsaved changes asks first.** Menu navigation and
  the browser's back already asked; the window's own exits did not, so an edit was lost without a
  word. The shell now raises the browser's "Leave site?" prompt (`beforeunload`) while the screen
  is dirty, like the Vaadin renderer. (Not in the embedded `<mateu-ui>`: the host page owns its
  window's unload.)
- **Redwood: a composed page is headed by its own title.** A Dashboard, SmartSearchPage,
  HeroSearchPage, GanttPage or DataManagement page has no `Page` node: its `@Title` only travelled
  as the window title, and the header showed the menu label instead (and the Gantt/Data Management
  heading text a second time). The screen now keeps its window title and the header prefers it to
  the menu label, so the page's own heading text is not repeated. The listing header
  (`oj-sp-smart-filter-search`) also shows the page subtitle, so a SmartSearchPage's
  `pageSubtitle()` is visible.
- **Visual editor: a component dropped on the Redwood canvas lands.** The canvas did not re-render
  when a palette drag started, so the Redwood frame was never told to let the pointer through and
  its iframe swallowed the moves and the release: the YAML changed only on the next click, nothing
  was selected and Undo stayed off. The drag is now part of the canvas state. (A drop on the Redwood
  canvas still lands at the end of the page: the frame's nodes cannot be hit-tested from the editor.)
- **Redwood: `@Zones` columns in a form.** A crud's detail or editor with `@Zones` +
  `@Section(zone=…)` arrives as a `ResponsiveGrid` of columns, but the one-column generic form won
  (the page has fields) and every section was painted stacked in one card. A grid of explicit tracks
  is now the page's body, like a slot template, with its fields editable in place. An entity page
  whose NARROW zone comes first is painted in its columns (the reverted item-overview template still
  claimed it and the page came out blank; the general overview template took it after an action).
- **Redwood: grid tracks of fixed length.** `gridTemplateColumns` with a `rem`/`px` track
  (`22rem 1fr`, `1fr 22rem`) split 50/50: the fixed track weighed like a `1fr`. Tracks are now
  measured against a desktop content width, and a row's twelfths always add up to 12. A column grid
  nested in a card (a CollectionDetail's list/detail inside its form card) is lifted out of it instead
  of stacking.
- **Redwood: Item Overview tabs.** On entry the first tab's content was shown but no tab was
  selected in the bar; it now selects the tab it shows (the one marked open, else the first). On a
  phone the tabs that do not fit went off the card with no way to reach them: the item overview's
  bar and the content tab strips now put them in an overflow menu.
- **Redwood: a wizard in a drawer advances.** A Drawer whose content is an `EmbeddedView` (the
  Guided Process Drawer) is painted from its embedded surface; the answer to Next re-rendered the
  overlay's frame instead and the drawer stayed on step 1. The re-render now goes to the surface and
  the drawer keeps its header — apps no longer need to return a new Drawer on every step.
- **Redwood: clicking a Gantt bar selects its task.** `Gantt.onTaskSelectionActionId` (GanttPage's
  `selectGanttTask`, DataManagement) and a PlanningBoard's `selectActionId` never fired: the chain
  dropped the selection changes JET reports as `internal` — which are the user's — and with the tasks
  inline in each row the selected key comes back null anyway. A click resolves the bar under the
  pointer (as the double click already did), once per pick. The done part of a coloured task is
  drawn in a darker shade of its colour instead of JET's one grey.
- **Redwood: General Overview content and `infoWidth()`.** Only the titled `Card`s of the page were
  drawn in the main area, so anything else `overview()` returned (a chart, a Markdown, an untitled
  card) was lost; every piece of the main slot is now a card, in order. Main and info are drawn as
  two columns at the widths of the overview's grid (`infoWidth()`, first when promoted) instead of
  a grid of cards where the info card fell wherever there was room.
- **Redwood: Welcome tiles show what their panels hold.** Each `DashboardPanel` kept only its text,
  its first metric or its first chart, so a `FeatureGrid` or a `Checklist` came out as an empty card;
  the chart was always moved to the end, drawn as bars with a fixed «Occupancy %» legend, and
  `colSpan`/`subtitle` were ignored. Every panel is now a tile in its declared order and width, with
  its subtitle and its content drawn like any page content (a `TrendChart` as its line/area chart).
- **Redwood: a Dialog shows its whole content.** A `Dialog` drew only the lines of text it held:
  an `EntityHeader`, a `Badge`, a `Meter`, a `StatusList`… inside it were lost (a `Drawer` drew
  them). A dialog with more than text is now drawn from its content, in order.
- **Redwood: a `Drawer` placed in the page** (a GanttPage's bottom panel, a docked side panel) had no
  view: its content came out loose, without its title. It is now a panel with its title as the
  header, collapsible when it says so.
- **Redwood: `MetricCard.icon`, `Meter` thresholds and unit, `info` status tone.** A metric's icon was
  not drawn (an icon name is Redwood's icon, an emoji is drawn as itself). A `Meter` showed
  `value / max` and ignored `unit`, `warnAt` and `dangerAt`: it now reads like the web renderer's —
  the value with its unit, the caption or else the fill percent, and the fill turning warning/error
  past the thresholds. A `StatusItem` coloured `info` had no colour.
- **Redwood: `EmptyState` icon and `StatusList` rows without avatar.** An empty state printed its icon
  name as text («vaadin:list-select Select an item»); an icon name is no longer part of the title (an
  emoji still is). A status list row without an avatar left an empty square before its title.
- **Redwood: HeroSection `centered` and `image`.** The flags reached the page as classes with no style:
  the texts were not centred and stayed dark over the darkened image (unreadable on a dark picture).

### Documentation

- The wizard page says outright that the last step field is the result screen (Next never reaches
  it, only the completion action does) and documents step toolbar buttons.
- **`GeneralOverview.recordLabel()`** labels the context switcher ("Requisition", "Customer"…).
  The `record` field lives in the base class, so a subclass had no way to label it. Blank by
  default (unlabelled, as before). `GeneralOverview` now implements `LabelSupplier` for it; a
  subclass that supplies labels of its own overrides `label(...)`. (Java)

- **A wizard in a drawer is described as what it is.** The drawer page, the page-template guide and
  core's long-drawer-wizard warning no longer imply Redwood renders its guided-process template in
  a drawer: the renderers draw the drawer's wizard as a generic wizard (Redwood: the step train),
  and the full-page Guided Process is a routed `Wizard` with `@WizardProgress(RAIL)`.

## [3.0-beta.7] — 2026-10-19

The residuals of the verification review: agent navigations honour only declared remotes (and answers from any other origin are rendered untrusted), path variants can no longer skip the JSON-body guard, data titles render as text everywhere, dev `save_spec` refuses script. Upgrade recommended.

### Security
- **The JSON-body guard decides on the canonical path.** MVC, WebFlux and Quarkus hand the filter
  the raw request URI while they route on the decoded one, so `POST /%6Dateu/mcp` or
  `/mateu/mcp;x=1` with `text/plain` still ran JSON-RPC, and on Quarkus a YAML mount's sync/SSE
  endpoints took a forged form post. The guard now matches the percent-decoded path without
  `;parameters`, empty or dot segments, in any case; Spring's CSRF exemption is granted only when
  the raw and the canonical path agree. (Java 5 adapters; .NET and Python check the matched
  endpoint and were not affected — the same spellings are now pinned there.)
- **A `Named` entity's `name()` is a data title.** It titled the page without `Templates.literal`
  and without `titleIsText`, so a record name planted markup in the header and a `${…}` in it was
  evaluated. It now renders as text, like a record's `toString()`. (Java)
- **`mateu_save_spec` (dev mode) refuses a page that would run code in the browser** — what the
  untrusted strip takes out of a pushed screen (`Element` `on…`/`import`/`srcdoc`/unsafe url
  attributes, `html: true`, script-capable or `mateu-*` elements, `javascript:` urls, `RunJS`, an
  action's `js`, a foreign `MicroFrontend`): a saved spec is served through the trusted render path.
  YAML aliases are expanded before the check. Shared cases `conformance/mcp/save-spec-script.json`.
  (Java, .NET, Python, sidecar)
- `mateu_save_spec` reads `${ secret.KEY }` (spaces) as a secret reference, as the interpolator
  does. (Java, .NET, Python)
- `mateu_dispatch_event` refuses the framework's own event names (the list every renderer drops,
  `conformance/client/agent-events.json`), so one renderer's filter defect is no bypass. (Java,
  .NET, Python)

### Fixed
- A crafted `__preview__` — a `Partial` with no `ref`, list items written as `null` — or a non-map
  `_editedRow` no longer logs an ERROR with a stack per request: null list items are dropped by the
  YAML loader, a ref-less partial renders nothing (WARN), the `update-row` refusal is shown as
  written. (Java, Python)

### Documentation
- `configuration.md`: `mateu.mcp.push.max-anonymous-sessions-per-address` and
  `mateu.micronaut.replace-json-mapper`. Known issues: Micronaut and Quarkus REST are stricter than
  the JSON-body rule. `SECURITY-DEPENDENCIES.md` re-checked over a full install (dead overrides
  removed); Dependabot also tracks `/demo` and `/e2e/sut`.

## [3.0-beta.6] — 2026-10-19

Fixes from the second independent pre-GA review: agent-authored screens are untrusted everywhere,
JSON-only request bodies, safer authoring actions, `update-row` and data titles hardened, the live
push plane tightened, release secrets scoped. **One breaking rule (415 on non-JSON bodies) — read
Behaviour changes before upgrading.** Upgrade recommended.

### Behaviour changes
- **Mateu's action endpoints accept only JSON bodies, on every adapter (breaking for non-JSON
  clients).** A `POST` to `<baseUrl>/mateu/v3/**` (sync, SSE, YAML mounts) or `/mateu/mcp` whose
  `Content-Type` is not `application/json` / `application/*+json` — `text/plain`, a form encoding,
  or none at all — now answers **415** with a plain-text body. The renderers, the native apps and the
  MCP sidecar already send JSON; a hand-written client (a `curl` without `-H 'Content-Type:
  application/json'`, a `fetch` posting a string, a beacon) must declare it. Out of scope:
  `…/mateu/v3/client-log` and `/mateu/dev/**`. (Java 5 adapters, .NET, Python)
- **`__validate__` answers 403** unless the call is an MCP tool call, or the app runs with
  `mateu.mcp.enabled=true` or in dev mode (the sidecar's authoring tools need one of those).
- **`update-row` is offered and accepted only by a crud with `@InlineEditing`** (and `canEdit()`):
  every crud used to advertise it; any other now answers 403.
- `mateu_save_spec` (dev mode) refuses more definitions than before — see Security.

### Security
- **An agent-authored screen is untrusted and runs no code (NB1).** A screen an agent sends — the
  chat's `render-screen`, a live push of kind `render` — was rendered like the app's own
  definitions, so an `Element`'s literal `onerror`, `html` content, `import` module, a `script`
  element or a `javascript:` link ran in the user's signed-in tab: a prompt-injected LLM could steal
  the token. Every shell (Vaadin, Redwood, React Native, IntelliJ) now calls `__preview__` with
  `_untrusted: true` and the backend strips everything script-capable (`on*`/`srcdoc`/`import`/unsafe
  url attributes, html content shown as text, code-loading or `mateu-*` elements, `RunJS` rules,
  action `js`, `AddContentToHead`/`Body`, `javascript:`/`vbscript:` urls, a `MicroFrontend`'s
  absolute `baseUrl`); the web renderers apply the same rules again in the browser. Shared cases:
  `conformance/untrusted/cases.json`. (Java, .NET, Python, all renderers)
- **React Native trusts no backend because a navigation names it (NB2).** A `navigation-requested`
  from the chat or live push carrying `baseUrl: https://attacker` used to send the Bearer token,
  `X-Session-Id` and the `@AppContext` values there; credentials now go only to the app's own backend
  or to a remote the app's menu declares.
- **Mateu's action endpoints accept only JSON bodies (NM1)** — the 415 rule above. Those are the
  requests a cross-site page can forge without a CORS preflight; before, Micronaut, Quarkus and
  Helidon MP (and the MCP endpoint everywhere, and .NET/Python) ran them, so a cookie-authenticated
  app was open to cross-site request forgery. Spring's CSRF exemption for Mateu's JSON calls relies
  on it. (Java 5 adapters, .NET, Python)
- **The reserved authoring actions are safe on the plain sync endpoint (NM2).** `__validate__` is
  gated (above). `__preview__` stays open — it is the render target of the chat, live push and the
  visual editor — but every reserved action now answers through the error boundary (a message +
  reference, never a raw 500), and every catalogue component previews with nothing set (`type:
  VerticalLayout` alone used to be an anonymous, log-flooding 500). (Java, .NET, Python)
- **`mateu_save_spec` (dev mode) saves only what a screen is made of (NM3).** A page, a layout
  envelope, a partial or a business-component catalogue — never a sources / environment / routes /
  actions / types / translations / mount / project definition, never a catalogue file name, and
  never a page that references a `${secret.…}`, marks a request `proxy: true` or overrides the url /
  headers / method / body of a source it names by `ref`. Before, an MCP caller in dev mode could
  re-point a proxied source at its own server and have Mateu send it the secret. Refusals are logged
  at WARN. (Java, .NET, Python, sidecar)
- **The log names a push session by fingerprint, never by handle (NM4).** Pairing and delivery were
  logged at INFO with the session handle — for an anonymously paired session, the credential. Logs
  now carry `s-` + the first 12 hex digits of its SHA-256 (identical in Java, .NET and Python).
- **Live UI push: anonymous UIs behind one address no longer lock each other out (NM5).** The
  per-owner cap (`max-sessions-per-owner`, 20) is now a signed-in user's only; anonymous sessions are
  capped per client address by the new, much higher `mateu.mcp.push.max-anonymous-sessions-per-address`
  (200; .NET `MateuOptions.McpPushMaxAnonymousSessionsPerAddress`, Python
  `add_mateu(mcp_push_max_anonymous_sessions_per_address=…)`). The address is the framework-resolved
  one (never a forwarded header Mateu reads itself); Helidon MP's JAX-RS leg now reports it too.
- **Pairing attempts are also counted per client address.** The 10-a-minute failure limit was
  bucketed per `X-Mateu-Agent-Key` only, so rotating the header gave a fresh bucket per guess while
  all anonymous callers shared one; the bucket map is now bounded (10 000). (Java, .NET, Python)
- **An agent dispatches only the events a screen declares (NM9).** Every event name an agent sent
  went out as a bubbling DOM event, so it could fire the framework's own
  (`server-side-action-requested`, `page-banners-received`, `route-changed`, `dirty`/`clean`…). Now
  only the built-in agent events, or one a view on screen subscribes to (`@SubscribeTo`) that is not
  a framework or DOM name, go out. Shared lists: `conformance/client/agent-events.json`. (web,
  Redwood; React Native and IntelliJ already delivered to their `@SubscribeTo` bus only)
- **The Redwood chat sends the token only where it is trusted (NM10).** It sent the stored Bearer to
  whatever `Chat.sseUrl` / `uploadUrl` a screen named; now only to the page, the shell's backend and
  the remotes its app names.
- **Inline row editing (`update-row`) is guarded like the editor's save (NM11).** A `@ReadOnly`
  field keeps the stored value, the row is laid over the stored record (its other fields survive),
  an id with no stored record is refused instead of inserted, and only a crud with `@InlineEditing`
  (and `canEdit()`) offers it. (Java, .NET, Python)
- **A page title that is data renders as text (NM12).** A record's own `toString()` titled the page
  and the web header rendered it as HTML, so whoever could name a record planted a tracking image or
  a phishing link in the header of everyone who opened it. Such titles travel marked
  `PageDto.titleIsText` (additive wire field; .NET `TitleIsText`, Python `title_is_text`) and render
  as text; declared titles (`@Title`, a `TitleSupplier`) keep their markup. (Java, .NET, Python, web)
- **A push session's secret hash is compared in constant time** in Java too (`MessageDigest.isEqual`;
  .NET and Python already did).
- **React Native: the push channel secret never comes from `Math.random`.** It fell back to it when
  `crypto.getRandomValues` was missing — Hermes' default — so on a device the 256-bit secret was
  predictable. `expo-crypto` now provides the secure source and the secret draw fails rather than
  fall back.
- **What an agent sends cannot forge or flood log lines.** The route / event / path an agent sends
  is logged through one helper (Java `LogSafe`, .NET `MateuLogging.Safe`, Python `log_safe`: clipped
  to 256 characters, control characters → `?`), and the ports clip a session's route to 512 like
  Java.
- **An agent's screen into the content asks before discarding unsaved work.** A `render-screen`
  with target content replaced the screen without the unsaved-changes check every navigation makes;
  Vaadin, Redwood and React Native now ask first (a drawer or dialog replaces nothing; IntelliJ opens
  a separate Preview tab).
- **Release workflows scope every credential (NM7).** The PyPI and NuGet publishes are split into a
  read-only build job and a publish job that alone holds the token (passed only through `with:`) or
  OIDC; the GPG key is imported right before `mvn deploy`, after `npm ci` and the Vite build;
  write permissions sit only in jobs that run no third-party code; every action is pinned by SHA.
- **The committed Claude Code settings are neutral (NM8).** `.claude/settings.json` no longer turns
  on `bypassPermissions` for whoever trusts the repository; personal modes go in the untracked
  `settings.local.json`.
- **Dependabot covers** the starters, pip, NuGet, the IntelliJ plugin, the VS Code extension and
  React Native (it tracked only the backend, the web monorepo, e2e, the docs and the actions).

### Fixed
- Python: the API freeze pins every public component (NM6) — 27 documented classes of
  `mateu_ui.uidl.components` (`VerticalLayout`, `FormField`, `Card`, `Notice`, `Chart`…) were missing
  from `__all__` and could change with no failure; a guard now fails on any public name left out.
- Python: `identity_from_claims` is public API (`mateu_ui.fastapi`, `mateu_ui.core`), as the docs teach.
- uidl: `@Documented` on the last three annotations without it (`GenericClass`, `KeycloakSecured`, `List`).
- `scripts/bump-example-version.sh` accepts a GA / patch release (`3.0.0`) and matches it on the
  next bump (it refused any version without a `-label.N` suffix).
- The visual editor's highlight pass is a no-op once the canvas has left the page (a flaky CI
  failure); `CSS.escape` has a fallback.
- The .NET YAML builder binds a string-valued map (an `Element` with `attributes:` rendered
  "Unsupported component: Element").

### Documentation
- `security.md`: the `@KeycloakSecured` `jsUrl` default is `https://esm.sh/keycloak-js@26.2.2`, and
  the CSP recipe says what that needs (NM13).
- `configuration.md` lists the `mateu.mcp.push.*` keys and `mateu.ui.modules`; `MATEU_MCP_ENABLED`
  works on Java too; parity gains the live UI push rows; the wire spec explains `consumedRoute` null
  vs `""` and the `KPIDto` discriminator; where the AI chat sits per shell variant; the support policy
  names the Quarkus version CI tests (3.40); the japicmp baseline is the one in `backend/pom.xml`;
  a Redwood static bundle names its manifest by an absolute path; the guides pin no release and a
  release deploy only names a version Central serves; the fixed "Vaadin foldout panels start
  expanded" known issue is gone; AI reference files and a demo use `HAMBURGER_MENU`.

## [3.0-beta.5] — 2026-10-19

Live UI push: an MCP agent can show a screen, navigate or dispatch an event in an open tab or app, paired by a one-time code.

### Added
- **Live UI push: an agent sends UI to a UI that is open.** With the MCP endpoint and
  `mateu.mcp.push.enabled=true` (.NET `MateuOptions.McpPush`, Python `add_mateu(mcp_push=True)`,
  `MATEU_MCP_PUSH_ENABLED` everywhere), each tab / app window keeps an *agent channel* open
  (`_agent-channel` over the existing SSE endpoint) and the shell offers **Connect AI**: a one-time
  pairing code, the connected agents, Disconnect. MCP tools `mateu_list_sessions`,
  `mateu_pair_session`, `mateu_push_ui` (validates first, then renders the page in that tab — content,
  drawer or dialog — through `__preview__`), `mateu_navigate` and `mateu_dispatch_event`. A caller
  reaches only its own user's sessions and the ones paired to it; rate and size limits, at most 20 live UI sessions per user (or
  per client address for anonymous UIs) besides the global 1000; every push logged. Wire: `AppDto.agentPush`, command `AgentPush {kind, event, detail}`. Identical in Java (5
  adapters), .NET, Python and the sidecar (which forwards to the app's `/mateu/mcp`), pinned by
  `conformance/mcp/push.json`; applied by Vaadin, Redwood, React Native and IntelliJ with the same
  code as the chat's events. (Java, .NET, Python, sidecar, Vaadin, Redwood, React Native, IntelliJ)

### Changed
- The chat's `sessionId` is the UI session id (the web's per-tab `X-Session-Id`; the native
  renderers' app session), shared with the agent channel.

## [3.0-beta.4] — 2026-10-19

The closing batch: the 3.x API frozen and enforced, a first-hour smoke against every release, the docs' code samples compiled, an AI plugin for Claude Code, one chat contract on every renderer, an MCP for authoring screens, and the product bugs those efforts found.

### Added
- **MCP for authoring UI.** The MCP endpoint (and the stdio sidecar) now also lets an agent *write*
  screens: resources `mateu://guide`, `mateu://catalog`, `mateu://schema/specs`, `mateu://schema/uidl`
  (shipped inside the app), and tools `mateu_list_components`, `mateu_get_component_schema`,
  `mateu_validate_uidl` (every error and warning with its JSONPath and line/column — unknown types
  and keys with a "did you mean", wrong values, `dataType: decimal`, undeclared actions, references
  to sources/partials/components/field types that do not resolve, and whatever the real loader still
  refuses), `mateu_preview_uidl` (renders the page and returns its projection) and, in development
  mode only, `mateu_save_spec` (writes into the specs directory; live reload shows it). Identical in
  Java, .NET, Python and the sidecar, pinned by `conformance/mcp/authoring.json`. (Java, .NET, Python,
  sidecar)
- A reserved sync action `__validate__` (`parameters._yaml` → report on `appData._validation`), what
  the tools are built on.
- The component catalogue `uidl-catalog.json`, generated with the schemas; every component's
  schema `$def` now carries a one-line `description` taken from the record's Javadoc.

### Changed
- The MCP tool texts and input schemas are the same in the four implementations
  (`additionalProperties: false` everywhere); `initialize` also advertises `resources`.

### Fixed
- The Java MCP endpoint answers a body that is not JSON with JSON-RPC `-32700` (and a non-object
  message with `-32600`) instead of failing the request.
- An MCP tool that fails unexpectedly answers the generic text with a reference id (logged under it)
  instead of the exception's message; a refused call is `Error: Forbidden`. (Java, .NET, Python,
  sidecar)
- A YAML preview that cannot be parsed says why (`Invalid YAML — line N (path): …`) instead of
  "Invalid or empty YAML"; `YamlUidlLoader.parseTextReporting` exposes the reason.

- **`Image.alt`** — the text alternative a screen reader reads (`""` marks the image decorative):
  `Image.builder().alt(…)` / `new Image(src, alt)` in Java (the existing constructors stay),
  `Image { Alt = … }` in .NET, `fluent.Image(alt=…)` in Python and `alt:` in YAML. Rendered as the
  `<img>` alt on Vaadin and Redwood, the accessibility label on React Native and the accessible
  name in the IntelliJ plugin. Wire: `ImageDto.alt` (additive).

### Behaviour changes
- Python: `Crud.save` and `Crud.delete` **refuse by default** with a user-facing "Not implemented"
  error naming the method to override (`FetchOnlyNotes cannot store changes yet: override
  save(Note) in FetchOnlyNotes.`), as `Crud<T>.Save`/`Delete` do in .NET (Java's `AutoCrud.store()`
  is abstract). They used to do nothing, so a crud that only implemented `fetch` answered "Saved" /
  "Deleted" and discarded every write. A crud that writes overrides both.

### Security
- Java: an `actionId` that names nothing on a plain view — no method, no field, no runner, and not
  advertised by the view — answers 403 with one WARN line, as on a CRUD and in the .NET and Python
  backends. It used to re-render the page with HTTP 200, so an unknown id looked like one that ran.
  The route load, the framework's reserved and app-level ids and every id the view advertises are
  unaffected.

### Fixed
- Java: a view whose fields are all `@ReadOnly` renders as a read-only form — its fields keep their
  labels and a `@ReadOnly` list of rows is a grid. It used to be taken for a page of components
  (a class counted as a form only with an editable field), so the labels vanished and the grid
  became its rows' text. (.NET and Python already rendered it; now pinned there too.)
- Python: an action returning a collection that holds the view (`[self, Message("Saved")]`)
  re-renders the view with its new state as well as showing the rest, as in Java and .NET. Before,
  the toast showed and the screen kept its old values.

### Documentation
- **The code samples of the docs are checked against the API.** Every Java, C#, Python and YAML block
  under `doc/` is compiled (against mateu-uidl + mateu-core / `backend/dotnet/src`), type-checked
  with mypy (against mateu-ui) or validated against `specs-schema.json` — `npm run check:snippets` in
  `doc/`, and the `snippets` job of the Docs workflow on PRs touching the docs or the authoring APIs.
  Running it the first time found about 190 samples out of date with the API (renamed constants and
  builder methods, removed annotations, missing required overrides, Java names in C#/Python
  samples…); they are fixed. Deliberate sketches opt out with ` ```java nocheck `.

### Added
- **SBOMs on every release.** The release workflow attaches CycloneDX (JSON) SBOMs to the GitHub
  release: the Maven artifacts, the web renderer's production npm dependencies, the Python wheel and
  the .NET packages (`scripts/release-sboms.sh`; nothing is added to a normal build).
- Docs: [Support policy](https://mateu.io/reference/support-policy/) (which versions get fixes, the
  supported Java / .NET / Python / framework / IDE versions) and
  [Known issues](https://mateu.io/reference/known-issues/) (current limitations with workarounds).

### Changed
- **The 3.x public API is frozen, and the build enforces it.** The Java compatibility check (japicmp,
  baseline `3.0-beta.1`) is now blocking by default for `mateu-uidl` and the archetypes of
  `mateu-core` (`mateu-dtos` stays report-only), and a break fails with the list of incompatible
  changes and the add + deprecate recipe. .NET pins every public member signature of `Mateu.Uidl`
  (not only the type names of `Mateu.Core`/`Mateu.AspNetCore`); Python pins the exports and the
  signatures of the `mateu_ui.uidl` decorators, functions and classes. See
  [Stability & versioning](https://mateu.io/reference/stability-and-versioning/#enforcement).

## [3.0-beta.3] — 2026-10-18

Fixes from a second external review.

### Fixed
- **A business component that references itself** — directly, through another component or through a
  partial — no longer crashes rendering, the static bundle export or the visual editor with a stack
  overflow: the cycle is cut at the repeated reference (a placeholder) and the rest renders. (Java,
  .NET, Python, visual editor)
- A partial inside a business component is expanded on the Java server too.
- `type: Partial` refs accept the same spellings in every backend and the visual editor: the short
  name, the classpath path (`specs/ui/partials/x.yaml`) or the specs-relative path
  (`partials/x.yaml`), `.yaml` or `.yml`.
- React Native and IntelliJ: a long-running task's stream re-authenticates on an expired session and
  retries once, like ordinary requests.

## [3.0-beta.2] — 2026-10-18

Security fixes from an external review. Upgrade recommended.

### Security
- **A YAML page hidden at its root answers 403.** A definition whose root (bare or the `layout:` of an
  envelope) is hidden from the caller by `eyesOnly:`/`access:` is refused before any state is
  hydrated or any action runs. Before, the caller's state and actions reached the view model, and an
  enveloped layout could be served in full. (Java, .NET, Python)
- **A failed personalisation never serves the unrestricted definition.** If applying the access keys
  or building the personalised spec fails, the request is rejected; a translation failure serves the
  restricted page untranslated. (Java, .NET, Python)
- **A configured auth token provider is authoritative.** A null, empty or failing answer sends no
  `Authorization` header instead of a token left in storage, and a request retried after a 401 no
  longer re-sends the previous token (web client and Redwood's embedded host header provider).

### Fixed
- A re-rendered `Element` dispatches the actions its current `on:` declares (no duplicate listeners,
  same DOM node), and removes the attributes, `style`, `class` and `slot` its definition no longer
  declares, leaving the component's own attributes alone (Vaadin and Redwood).

## [3.0-beta.1] — 2026-10-18

The first beta. Everything since the beta candidate (3.0-alpha.426): the last review findings, the
owner decisions, the parity audit and the new-project polish. From here on, API changes follow the
[stability policy](https://mateu.io/reference/stability-and-versioning/) — add and deprecate, never
remove silently. Upgrading from an alpha: read
Migrating from alpha (a page of the pre-release docs).

### Behaviour changes
- **Money follows the UI locale** (3.0-alpha.430). A bare number with the money stereotype is
  formatted in the app's locale (`AppDto.locale`, else the browser/device/IDE) on Vaadin, Redwood,
  React Native and IntelliJ; the hard-coded `de-DE` is gone. An `Amount` keeps its own locale and
  currency; read-only money fields on detail pages are formatted.
- **CRUD "Add another" moved** from the record view toolbar to the toast that confirms a create
  (Java, .NET, Python; `addAnotherLabel()` still sets its text).
- **Renderer jars ship each asset once**, under `static/` (about half the size); Quarkus serves it
  through `ClasspathAssets`. Apps that referenced `META-INF/resources/...` paths of the renderer jars
  must use `static/...`.
- **Redwood**: the jar's index page is written by Mateu; no Oracle starter file is redistributed.
  A remote screen's `Element` loads its `import` from the remote's origin; a foldout panel declared
  `open=false` starts folded.

- **.NET: the `Mateu.Core` engine is internal.** `SyncHandler`, `MateuRegistry`, `ReflectionMapper`,
  `ComponentMapper`, the route/YAML/MCP machinery and the other engine types (43 of the 50 exported
  types) are no longer public; an app uses `Mateu.Uidl` + `AddMateu` / `MapMateu`. Still public:
  `DevSpecs`, `ISpecsCache`, `PartialRegistry`, `DocumentStore`, `BuiltInCsvExporter`,
  `InferenceSwitches` and the type forwards. Hosting the engine outside ASP.NET Core is no longer
  supported; register component adapters as `IComponentAdapter` services instead of
  `MateuRegistry.RegisterAdapter`. Pinned by `PublicSurfaceTests`.

### Fixed
- New projects look finished: no empty band above a MENU_ON_TOP bar without logo or widgets, a real
  dashboard template (one title, page width, a chart and a table), spacing above YAML form buttons,
  no blank header over a listing, the TABS shell title aligned with the content.
- Data links and rich text are safe on React Native and IntelliJ (3.0-alpha.427).
- .NET `[Money]` / Python `Money()` listing columns carry the money stereotype.
- The IntelliJ plugin uses no deprecated platform API on 2025.2 / 2025.3.

### Deprecated
- **Python: one namespace.** The `mateu-ui` wheel installs ONE top-level package, `mateu_ui`
  (`mateu_ui.uidl`, `mateu_ui.dtos`, `mateu_ui.core`, `mateu_ui.fastapi`), instead of four generic
  ones that could collide with other distributions. The old names (`mateu_uidl`, `mateu_dtos`,
  `mateu_core`, `mateu_fastapi`) still ship for the whole 3.x line as aliases of the SAME modules —
  submodule imports included (`from mateu_core.mapper import ReflectionMapper`) — and each emits one
  `DeprecationWarning` naming the new path. Type checkers only see the new paths (the aliases carry no
  `py.typed`). Starters, samples, the project generator and the docs use `mateu_ui.*`. The version
  now lives in `mateu_ui.__version__` (`mateu_ui.core.__version__` is the same value).

## [3.0-alpha.426] — 2026-10-18 (beta candidate)

The beta candidate: the refactor phase and every fix from the independent pre-GA review. Read
**Behaviour changes** before upgrading.

### Security
- **Strict action mode is the default** (Java): an `actionId` runs a method only when it is marked as
  an action or its id is advertised by the view (a component, a trigger, a menu rule, `@OnRowSelected`,
  a column action…); an unadvertised public method answers 403, as in the .NET and Python backends.
  `mateu.actions.strict=false` restores the old convention.
- **CRUD saves are not a mass-assignment channel**: an edit saves the record its route names (its
  id and its read-only / hidden fields keep the stored values), a create ignores the read-only and
  hidden-in-create fields of the posted state.
- An **unknown `actionId`** is a refused request on every backend — HTTP 403 and one WARN line, the
  same answer for a CRUD as for any other view (Java used to log an ERROR with a stack trace for a
  CRUD; .NET and Python answered an "Action not found" toast).
- **Data HTML is sanitised with an allow-list** (web): no custom element from data except
  `vaadin-icon`, no form controls; interpolated data in titles, texts and headers is text; markdown
  values render through Mateu's policy (`mateu-markdown`). Redwood header widgets and `Element`s
  with data go through the bridge's whitelist sanitiser; data-bound `href`/`src` are safe links only.
- **Credentials stay in scope**: the Bearer token, session id and app context go only to the page
  origin, the shell's backend and the remotes the app names — web, Redwood, React Native, IntelliJ.
- Active document types (HTML, SVG, XML, script) are never inlined or shown in the app's origin:
  they are parked and served sandboxed.
- The Vaadin page runs under `script-src 'self'` (the theme script is external, the remaining
  inline scripts carry CSP hashes); no template markers or Vite icon in a served page (Java, .NET,
  Python).
- The expression sandbox hands out no property descriptor and takes no forbidden function as a
  callback; the idle sign-out never follows a `javascript:` URL; a login flow's `?continue` never
  becomes a route parameter.
- The client-log endpoint is rate-limited per user / client address.

### Behaviour changes
- **Spring Security works out of the box**: Mateu exempts its own JSON endpoints from CSRF
  (`MateuCsrfAutoConfiguration` / `MateuCsrfWebFluxAutoConfiguration`); a 403 Mateu did not send
  (CSRF, the framework's security, a proxy) gets its own message instead of "You are not allowed".
- **Mateu's settings are read from the framework's configuration** (`application.properties`,
  MicroProfile Config, Micronaut config) as well as `-D` and environment variables.
- The no-security-module startup notice is a WARN.
- The runtime bundle endpoint (`GET /mateu/v3/bundle`) answers a failure through the error boundary
  (generic text + reference; the exception only with `mateu.errors.detailed`), as valid JSON.
- The mobile manifest's `wireVersion` is the envelope's (`"3.0"`) in Java, .NET and Python.
- .NET `Crud<T>.Save` / `Delete` **refuse by default** instead of silently dropping writes —
  override them. .NET crud ids come from `[Id]` (else `Id`, else the crud is refused); `Find` gets
  the filter state on the capability-listing path.
- .NET header badges, `[Hidden]` and `[Kpi]` follow Java's semantics; Python `eyes_only("admin")`
  takes a single string as one name.
- Optional web elements (chat, workflow, form editor, planning board, Gantt, matrix grid,
  signature, camera, markdown, date-range picker) load on first use; the classes stay exported from
  `mateu-vaadin`, but code that creates these elements before Mateu draws one must `await
  ensureElement(tag)`.
- Form rules settle before rendering: one render per change (was 2–3); an effect that held only
  in the middle of a rule chain no longer fires.
- Redwood: `?.`, `??` and regex literals in rules; `state:`/`appState:` seeds, `initialData` and
  the query string on statically served loads. React Native and IntelliJ: `?.` and regex literals.
- Core registries load under a lock instead of a monitor (no virtual-thread deadlock on a cold
  burst); the Micronaut adapter looks beans up without exceptions.
- A .NET or Python server that serves no web renderer answers a browser opening its mount with a
  short page explaining the sync API and `MATEU_UI` (still status 404).

### New
- The .NET and Python ports gained page toolbar actions (`[Toolbar]` / `@toolbar`), triggers
  (OnLoad / OnSuccess / OnError / OnValueChange), field help, placeholder, autofocus, step and slider
  bounds, and the generic fluent components (Breadcrumbs, Icon, Notification, Element, Tooltip,
  Details, SplitLayout, ConfirmDialog). An `info` toast variant everywhere.
- `wire-schema.json`: the response wire and the request, generated and pinned; a removed or
  renamed member fails the build.
- The canonical endpoint is named: `POST {baseUrl}/mateu/v3/sync/{route}`.
- Public API: `@Internal` marks plumbing outside the stability promise; every annotation has a
  `@Target` and `@Documented`; positional uidl records have builders; Python `ActionRequest` /
  `current_request` are public; .NET `MateuForbiddenException` lives in `Mateu.Uidl`, deprecations
  carry DiagnosticIds (`MATEU001`–`003`).

### Deprecated
- `Result` and `Stepper` wire types (registered, never produced); the dead `@List` annotation;
  `JwtExtractor` (→ `IdentityResolver`); `DashboardLayout` / `ContentLayout` are now for removal
  (→ `ResponsiveGrid`); the `RunActionUseCase` / `ComponentStateHelper` state statics (→ `ComponentState`).

### Fixed
- Scanning `specs/ui` inside a jar no longer closes the JVM-cached JarFile ("zip file closed" under
  concurrent load, seen on Quarkus).
- Bean-validation messages follow the request's language (English when it names none); a `@Size`
  condition holds for a valid length; a definition-only YAML page names the window.
- Redwood: the create/edit drawer validates before Save leaves and marks its fields; header widget
  links navigate again.
- CRUD import: the dialog's upload hands the success handler the response it reads.
- React Native and IntelliJ: a non-proxied `@RestAction` naming its source by ref fetches the
  resolved endpoint; registrations stay per session / per app.
- IntelliJ: a drawer, dialog or confirm dialog renders in place in a headless render.
- The Vaadin renderer prints no Lumo / vaadin-card warnings of its own in the console.

### Performance
- Singleton beans on the request path are resolved once; view-model injection points are found
  once per class; the structure hash is digested while the canonical JSON is written; `specs/ui` is
  walked once per classloader.
- Eager web bundle 678.8 → 604.1 KB gzip (lazy optional elements); `mateu-field` split.

### Docs
- Security guide (CSRF, strict actions, identity source), configuration, the C# and Python manuals,
  `static-ui.md`, the wire specification (schemas, MCP tool names), navigation/shell pages and
  `parity.md` now describe what ships; one "Imports" callout per Java sample page; the Micronaut
  page covers virtual-thread pinning on JDK 21–23; starters and guides point at the latest release.

### Build and CI
- e2e runs as three parallel legs; backend tests in one Maven build; client conformance corpus
  (expressions, route params) in all four renderers; core layering and request-budget tests.

## [3.0-alpha.425] — 2026-10-17

Optimistic locking in the browser, new field types, MCP fixes and raised test coverage.

### Added
- Field types `BigInteger`, `java.util.Date`, `java.sql.Date`, `ZonedDateTime`, `File`, `Optional<…>`;
  `Status` fields render.
- Grid column groups reach every renderer.
- REST sources named by `ref` work on pages without an app shell (`UIIncrementDto.restSources`).

### Fixed
- **Optimistic locking**: the conflict dialog's Reload / Overwrite work in the browser (routed editor
  and drawer); texts in English and translatable; `@Version` hidden on edit forms.
- MCP: listings, search text and results, content under an app shell and `@EyesOnly` action
  filtering — Java, .NET, Python and the sidecar.
- Derived OpenAPI / generated server: path parameters as `{id}` / `@PathVariable`.
- Menus of non-root apps no longer double the mount; drawer forms validate in the browser;
  read-only passwords are masked; `@SeparatorBefore` inside `@Tab`; React Native button routes
  navigate; ~25 smaller renderer and port fixes.

### Build and CI
- Coverage raised with ratcheted floors (core 89 %, web lib 93 %, Vaadin 86 %, ports 95–97 %) and
  an end-to-end `journeys` suite.

## [3.0-alpha.424] — 2026-10-17

The .NET and Python servers serve the web renderer themselves.

### Added
- **The .NET and Python servers serve the web renderer**: `MapMateu(ui:)` (.NET), `add_mateu(ui=…)`
  (Python) or `MATEU_UI`.
- Any `specs/ui` file declaring `type: Types` is read; the ports' YAML gains `Listing` over a REST
  source and RouteLink buttons; .NET `PageBanners.Replace/Append`; .NET/Python record pages are
  titled by the record.

### Fixed
- Redwood: islands held by form fields, drawers under dialogs, `Callable<Component>` holders, the
  `@Toc` index, calendar event and map marker clicks.
- Listings send one search per delete/bulk action and per filtered deep link; `?page=N` deep links
  open that page.
- Number fields keep numbers in the state; `Callable<String>` renders as read-only text.
- IntelliJ: canvases (Gantt, Kanban, planning board, matrix grid) keep their height on long pages.

## [3.0-alpha.423] — 2026-10-17

GA walkthrough, batch 2: YAML authoring, data and tooling, native renderers and the ports as servers.

### Fixed
- GA walkthrough batch 2: YAML authoring, data and tooling (wizards, editor, bundle, OpenAPI), the
  native renderers and the .NET / Python servers — each fix with a permanent test.
- Helidon, Quarkus, Micronaut: refused YAML routes and streamed actions answer 403; data fetches to
  the index answer 404.
- React Native: stack-aware navigation (a saved create/edit form gives its place to the record);
  numeric and rich-text fields.
- .NET / Python: terminal-route rule aligned with Java; .NET `[Range]` follows Bean semantics.
- IntelliJ: the global-search editor has an accessible name.

## [3.0-alpha.422] — 2026-10-15

Redwood: pages whose header paints the toolbar keep their tables and web components.

### Fixed
- Redwood: a page whose header paints the toolbar keeps its tables and web components (since
  alpha.417 the content was JSON-copied, so embedded grids lost their data provider).

## [3.0-alpha.421] — 2026-10-14

Listings inside drawers and dialogs on Redwood.

### Fixed
- A `Listing` embedded in a Drawer or Dialog is drawn as a listing on Redwood (search, columns,
  paging, first page on opening, row clicks in the overlay), and its first search is no longer
  refused.

## [3.0-alpha.420] — 2026-10-14

Redwood scroll position on navigation.

### Fixed
- Redwood: another screen opens at its top (not on back/forward, deep links, live reload or embedded).

### Build and CI
- The Redwood suites run in English whatever the machine's locale.

## [3.0-alpha.419] — 2026-10-13

Wizard Back button and Redwood page bands.

### Fixed
- A wizard draws no Back button on the first step shown.
- Redwood: an `EntityHeader` fact with an action is not taken for a page button; content is no
  longer hidden under a sticky page band.

## [3.0-alpha.418] — 2026-10-13

Crud record pages: page types, widths and the folded section bar.

### Fixed
- A crud's record page is typed `detail` and its editor/creation form `form` (an explicit
  `@PageTemplate` still wins); an edge-to-edge form keeps its gutter; the folded section bar pins
  under the whole header block and the scrollspy highlights the clicked section.

## [3.0-alpha.417] — 2026-10-13

Redwood wizard navigation, tab buttons and light-only theme.

### Changed
- Redwood is light only: `@App(themeToggle)` is ignored there and no stored or OS dark preference
  applies (Vaadin unchanged).

### Fixed
- Redwood: leaving a wizard replaces it; a tab's buttons stay in their tab and the page toolbar is not
  repeated under the content.

## [3.0-alpha.416] — 2026-10-13

Actions on `EntityHeader` facts; Redwood forms in overlays keep their layout.

### Added
- `EntityHeader` facts can carry an action (an icon button after the value) — Java, .NET, Python;
  Vaadin, Redwood, React Native, IntelliJ.

### Fixed
- Redwood: a form in a Drawer or Dialog keeps its layout (section columns, `maxColumns`, rows, the
  dialog width, the title once).

## [3.0-alpha.415] — 2026-10-12

GA walkthrough, batch 1: ~120 fixes, each with a test.

### Changed
- **`@Button`/`@Toolbar` actions answer "There are validation errors"** when the form breaks a
  bean-validation constraint: the server re-checks what the browser enforced.
- An app naming no home opens on its first menu item; YAML apps are served next to `@UI` apps on
  every adapter; error toasts stay until dismissed; `List<Enum>` is a multi-select; markdown/html
  fields edit with a preview; Redwood keeps listing state in the URL.

### Fixed
- ~120 fixes across the app shell and navigation, actions/events/overlays, forms/fields/wizards,
  page archetypes, display components, listings and CRUD — each with a test. Redwood no longer
  answers 400 on page load.

## [3.0-alpha.414] — 2026-10-12

Lambda buttons work again; card menus authored in YAML.

### Added
- **Card menus authored in YAML**, emitted by static bundles and edited by the visual editor.

### Fixed
- **Buttons with a lambda handler** (`new Button("Increment", () -> …)`) work again — since alpha.411
  they were not advertised to the browser; a lambda button inside a `Card` is runnable too.
- A YAML menu group no longer prefixes `null/` to its entries' routes.

## [3.0-alpha.413] — 2026-10-12

Every new project is a working app; YAML parity for page and shell headers.

### Added
- **Every new project is a working app**: the New Project wizard (IntelliJ, VS Code, archetype) generates
  an app shell with a menu, a Home page and the Products CRUD on every flavour × runtime.
- **YAML parity**: page header extras (`overline`, `titlePlaceholder`, `timestamp`, `badges`, `kpis`,
  `peerNav`, `recordSwitcher`, `banners`, `fabs`) and app-shell header features (`contextSelectors`,
  `headerActions`, `notifications`, source-backed `globalSearch`) are authorable in YAML;
  `pageType:` on YAML pages; .NET and Python gain YAML `type: Form` pages.
- Redwood: full page header and source-backed inbox / global search.
- Ports: listing/CRUD wire parity with Java (five new conformance cases), `HomeRouteSupplier`.

### Fixed
- Ports: delete acts on the selected rows; the Id column links to the record.
- IDE: the Mateu YAML schema applies in IntelliJ; visual editor fixes; New › Mateu wizards no longer
  trap on "already exists"; the New Project wizard validates inline.

### Documentation, starters and demos
- "What a Mateu UI is made of" and a top-down UX guide.

## [3.0-alpha.412] — 2026-10-12

External Mateu UIs, the mobile hub (server side) and the pre-beta API decisions.

### Breaking
- **.NET / Python proxied REST calls surface failures** like Java: a >=400 or transport error
  answers `_restfetchError {status, message}` instead of an empty `_restfetch` the renderer read as
  success; values interpolated into a JSON body are escaped; .NET sends a declared `Content-Type`
  (it was dropped, so a JSON body travelled as `text/plain`); .NET answers a malformed sync body with
  an error toast instead of a raw 500.

### Added
- **Mateu mobile, phase 1 (experimental)** — the server half of one generic Mateu app to which UIs
  are added by QR, like accounts in an authenticator ([Mobile app](https://mateu.io/ux-patterns/mobile-app/)):
  - `GET <baseUrl>/mateu/v3/manifest`: public, cacheable JSON with the UI's name, short name,
    icon, theme colour, wire and minimum app versions and, optionally, the OpenID Connect issuer +
    client id the host app trusts. Values come from `@Title`/`@Logo`/`@App(accentColor)`, the
    new `@MobileApp` and the `mateu.mobile.*` settings (system property or `MATEU_MOBILE_*`
    env var, which win). Served by the five Java adapters (`@UI` and YAML mounts), ASP.NET Core
    (`[MobileApp]`) and FastAPI (`@mobile_app`), member for member. Mateu still validates no
    token: the manifest only names the identity provider.
  - "Open on mobile": `@App(mobileQr = true)` / YAML `mobileQr: true` / `[App(MobileQr = true)]` /
    `@app(mobile_qr=True)` → `AppDto.mobileQr` → a header button (Vaadin and Redwood) opening a
    dialog with the QR of `https://mateu.io/add?u=<base URL>&r=<route>`, the link to copy and,
    on a phone, an "Open in the Mateu app" link instead. The QR is drawn by Mateu's own
    dependency-free encoder, in a lazy chunk.
  - `mateu.io/add`, the landing page the link opens when the app is not installed (store links are
    placeholders until the app is published), plus templates of the universal/App Link files.
- **Using external Mateu UIs**: a third-party UI module (a jar of `@UI` screens, e.g. a workflow
  engine's console) is mounted in-process by naming its package — `mateu.ui.modules=…` or
  `@EnableMateuUiModules` (Spring MVC and WebFlux) — since Mateu no longer scans `io.mateu.*`; a
  named package with no beans is warned about. Guide *Using external Mateu UIs*, with EventConductor
  as the worked example (`demo/demo-eventconductor`, `e2e/external-ui-probe.mjs`).

### Public API
- **Pre-beta API decisions** (3.0-alpha.412; the owner's resolutions of the open questions in
  `design/api-freeze-review.md`). Nothing is removed — every rename is an addition plus a deprecation:
  - **Wire DTOs are outside the Java binary promise**: the contract of `mateu-dtos` is the JSON wire,
    versioned by `wireVersion`. japicmp still reports on it but never blocks for it, so the allowlist
    no longer needs an entry per new wire field. Build DTOs through their builders.
  - **japicmp baseline → `3.0-alpha.411`**; the allowlist is back to the sentinel (every entry
    described the diff against alpha.408), and `-Dmateu.api.enforce=true` passes.
  - **The wire now says `HAMBURGER_MENU`**: the Java, .NET and Python servers send the right
    spelling; every first-party renderer accepts both (`HAMBURGUER_MENU` from an older server still
    renders), as the web and Redwood renderers have since 3.0-alpha.387. `AppVariantDto.HAMBURGUER_MENU`
    is deprecated. A renderer that only knows the old spelling (pre-alpha.387, or a custom one) would
    not draw the hamburger chrome for a new server — ship server and renderer together.
  - **`HeaderBadgesSupplier`** (`headerBadges()`) — named after `@BadgeInHeader` — replaces
    `BadgeSupplier`, which is deprecated and keeps working.
  - **`Button.resolvedActionId()`** — the id the button dispatches (declared, else derived from the
    label); `getActionId()` is deprecated (same value). `actionId()` stays the declared one. No wire
    change.
  - **`@KeycloakSecured` is deprecated** (still works): identity comes from the host framework's
    security or a `PrincipalResolver` — see the Security page.
  - **Inference switches unified**: `mateu.layout.inference.enabled` (default `false`) and
    `mateu.page.inference.enabled` (default `true`) — system property or `MATEU_…` env var; .NET
    `Mateu.LayoutInference.Enabled` / `Mateu.PageInference.Enabled`; Python
    `MATEU_LAYOUT_INFERENCE_ENABLED` / `MATEU_PAGE_INFERENCE_ENABLED`. The old
    `mateu.layout.inference` / `mateu.page.inference.disabled` (and the .NET switches) still work and
    warn once.
  - **.NET code-authoring types in `Mateu.Uidl`**: `IRouteEntrySupplier`, `IAppSupplier`,
    `IMenuSupplier`, `AppShell` and `RouteEntry` moved to the `Mateu.Uidl` assembly (same full names;
    `Mateu.Core` type-forwards them), so a UI-only module can author routes and shells in code.
  - **Python `Length`** is the length constraint; `Size` is deprecated (warns) — in Java and .NET
    `Size` is the sizing intent.
  - **Port idioms documented** in the parity matrix (menus, KPI, wizard steps and completion,
    progress style, edit-in-drawer, action options, toast variants). The port-only `[Secured]` /
    `@secured`, which was silently ignored, is now **enforced** with the semantics of
    `EyesOnly(permissions = …)` (view and actions 403, menu entries hidden) and deprecated in favour
    of `EyesOnly` — a view that carried it is no longer open to everyone.
- **The whole row opens the record**: on a navigable listing (a view per row, or `rowRoute`) a click
  anywhere on the row opens it — not only on the id link — in the web (Vaadin), Redwood, React
  Native and IntelliJ renderers. Clicks on the selection checkbox, on inline editors and on display
  columns (buttons, links, menus, action groups, components, columns with their own action) keep
  doing their own thing; Enter on a focused row opens it.
- **KPI timeframe** (`@Experimental`): `MetricCard.timeframe` ("Last 7 days") is shown under the
  value in every renderer and is part of the tile's accessible name; a dashboard whose KPI tiles
  carry no timeframe logs a one-time hint. Also in .NET (`Timeframe`) and Python (`timeframe`). The
  dashboard page gained a KPI checklist.

### Fixed
- **A remote screen under a YAML shell** (`type: AppShell` with a `RemoteMenu`) answered "Page not
  found" on a reload, a bookmark or a shared link: unclaimed routes are now offered to the shell's
  remotes, as an `@UI` class shell always did.
- **A custom element of a remote screen** (`Element` with `import: /…`) loaded its module from the
  shell's origin and 404'd; a root-relative module url of a remote screen is now resolved against
  the remote's origin (which must serve it with CORS).
- **Non-root apps**: no loop on mount-prefixed routes; route-typed `@Menu` entries go to the route they
  name on every adapter.

### Documentation, starters and demos
- Docs repositioned around "define the UI once — YAML, the visual editor, or code in Java, C# or
  Python — and render it anywhere, served or static"; guides for app stores, Netlify and Hetzner.
  Demos moved to `swapi.mateu.io` / `demo.mateu.io`.

### Build and CI
- NuGet and PyPI (`mateu-ui`) published through trusted publishing; adapter coverage covers YAML
  mounts and the runtime bundle.

## [3.0-alpha.411] — 2026-10-10

UX review of every renderer (method: *How Mateu's UX is evaluated*); findings in `design/ux-review/`.

### Fixed
- **Web (Vaadin + Redwood)**: axe violations across 580 screens fell from 1,193 to 136; synthetic
  users completed 24/28 tasks (was 13/28). Forms, tabs and accordions collapse to one column on
  phones; safe delete (disabled until rows are selected, confirmation defaults to Cancel);
  accessible names; contrast; Redwood dark mode; one icon family per renderer; search finds what
  the listing shows; numeric columns typed, right-aligned and locale-formatted (Java, .NET,
  Python); validation messages use field labels.
- **React Native**: New/Delete sent their request; values no longer go missing; AA contrast; row
  selection for screen readers; Android Back; retry after a failed load. **IntelliJ**: badge
  contrast, accessible names, KPI tiles.
- **No silent failures**: a missing annotation processor, two root UIs, an unparseable YAML
  definition (file, line, key, valid values) and a missing layout file are reported clearly in
  Java, .NET and Python.

### Build and CI
- A CI ratchet against hard-coded design values (`scripts/check-design-tokens.mjs`).

## [3.0-alpha.410] — 2026-10-10

Security (identity only from the host framework), Mateu ships UI only, documents and printing.

### Breaking
- **Roles no longer come from unverified tokens** (security). `@EyesOnly`, `@ReadOnlyUnless`,
  `@DisabledUnless`, YAML `access:` and menu visibility used to read the Bearer token's payload
  without checking its signature, so anyone could forge roles. **Mateu does not authenticate**: the
  caller's identity now comes only from the principal the host framework authenticated (Spring
  Security, Quarkus `SecurityIdentity`, Micronaut `Authentication`, the JAX-RS `SecurityContext`
  on Helidon) or a `PrincipalResolver` bean the app registers (`io.mateu.uidl.security`). A token
  on its own grants nothing; with no security module on the classpath a WARN at startup says
  restricted UI will be hidden. .NET already read only `HttpContext.User`; Python reads
  `request.state.mateu_identity` or Starlette's `AuthenticationMiddleware` (`jwt_identity_provider`
  and the `jwt` extra are removed). A field hidden by `@EyesOnly` is also left out of the
  component state. `java-jwt` is no longer a dependency of `mateu-core`.
- **Spring: no more component scan of all `io.mateu`.** The generated configuration used to scan
  the whole package, pulling in the beans of any third-party library living under `io.mateu.*`
  (e.g. a workflow engine's own UI). Mateu's beans now come from the adapter's auto-configuration,
  which scans only Mateu's packages. Apps no longer need `scanBasePackages = "io.mateu"` — drop it
  (and scan your own packages if your code lives under `io.mateu.*`).

### Added
- **Documents and printing** (`@Experimental`): an action returns a `Document` (filename, media
  type, bytes or a lazy supplier, `inline`|`attachment`, `printed()`) and the client shows it in a
  new tab, downloads it or opens the print dialog for it. Small documents ride the response; large
  and lazy ones are fetched once from a short-lived URL, `<baseUrl>/mateu/v3/documents/<token>`,
  served by all five Java adapters, ASP.NET Core and FastAPI. `UICommand.print()` prints the current
  page without the app chrome (Ctrl+P too). Mateu delivers documents but does not produce them:
  `DocumentRenderer` (HTML in, bytes out, laid out by a `PageSetup`) is a port the application
  implements with the library of its choice — no implementation ships. Vaadin, Redwood, React Native
  (system browser / share sheet) and IntelliJ (save dialog / OS viewer / print). See *Documents and
  printing* in the UX patterns.
- A JPA (`jakarta`/`javax.persistence.Version`) or Spring Data `@Version` on an entity now joins
  Mateu's optimistic locking: same conflict dialog, version incremented by the provider, not by Mateu.
- Visual editor: canvas ⇄ Layers ⇄ Properties selection, a project image picker, and navigation
  editing on the Board.

### Public API
- **API freeze review** (before the beta; full report in `design/api-freeze-review.md`):
  - **Deprecated** (still working; each names its replacement — see
    Migrating from alpha (a page of the pre-release docs)):
    `AppVariant.HAMBURGUER_MENU` → `HAMBURGER_MENU`; the never-read `@GenericClass`,
    `annotations.ActionType`, the empty `ActionPosition` / `ActionStereotype` / `ActionThemeVariant`
    enums, `Binding`/`BindingSource`, `ClientSideEvent`, `Destination`, `ListAdapter` (→ `Listing`),
    `ColumnLayoutSelector`; 28 wire DTOs that no live DTO reaches. .NET marks `DashboardLayout` /
    `ContentLayout` `[Obsolete]` and Python warns on them, like Java's `@Deprecated`.
  - **`@Experimental`** now covers the 3.0-alpha.409 pattern-gap and PMS-parity APIs (display options,
    wizard drafts/hooks, record switcher, docked panels, `@Section` affordances, hero tones,
    `UICommand.announce`, pre-search content, action panel, matrix grid, map markers, drag rows /
    drop zones, access keys, card menus, calendar views, popovers/tooltips, row tones, reorderable
    dashboards, the action catalogue, the not-found page).
  - The stability page carries a **generated Stable / Experimental / Deprecated / Internal list** by
    package (`ApiStabilityListTest` fails when it is stale), and defines what the beta promises.
  - **japicmp** compares against `3.0-alpha.408` under the `mateu-*` ids; `-Dmateu.api.enforce=true`
    makes it blocking (it passes today); flip the default at the beta tag.
  - `DeprecationsNameTheirReplacementTest` (Java), `ApiFreezeTests` (.NET) and `test_api_freeze.py`
    (Python) fail on a deprecation that does not name its replacement.
  - Parity: .NET `AppVariant` constants and Python `AppVariant` enum (the right spelling travels under
    the wire name every renderer reads); Python aliases `BadgeInHeader` (= `HeaderBadge`) and
    `PageWidthStyle` (= `PageWidth`); 15 public Python names that were missing from
    `mateu_uidl.__all__` added.
  - `HeroSection` and `FoldoutPanel` regain their 3.0-alpha.408 constructors (alpha.409 had dropped
    them when adding `tone` / `summary`).

### Mateu ships UI only
- **Listing export engines are the application's.** The `mateu-export-excel` (Apache POI) and
  `mateu-export-pdf` (PDFBox) modules are **removed** (with their relocation poms and BOM entries),
  and no spreadsheet / PDF library is in Mateu's dependency graph any more. Mateu keeps everything
  that is UI — the Export buttons, the choice of columns, rows and filters, the download — and
  generation is a port the application implements: `ListingExporter` (`format()` +
  `export(ListingExport, HttpRequest)` → `ExportedFile`), replacing `ExcelExporter` / `PdfExporter`
  / `CsvExporter`. A listing opted into Excel / PDF shows the button only while an exporter for that
  format is registered; a request for a format nobody writes is answered with a message, never a 500.
  CSV keeps its dependency-free built-in writer. Same in the ports: .NET `IListingExporter` (the
  hand-written xlsx / PDF writers are gone), Python `ListingExporter` (the `export` extra with
  openpyxl / reportlab is gone). See Migrating from alpha (a page of the pre-release docs).
- **`agent-cli` and `agent-cli-companion` removed** — the development bridge from the AI chat to a
  local LLM CLI is not UI. The chat panel, its SSE contract and the MCP endpoint stay; the chat no
  longer probes `127.0.0.1:8776` for a local companion (web and Redwood).

### Fixed
- **Enum values in grid and listing cells** read as their labels ("In house", not `IN_HOUSE`) on
  every renderer — the same `@Label` > `toString()` > humanized rule the form options use, carried
  as `GridColumn.valueLabels`. Rows keep the raw value (sorting, filtering, selection, editing).
  Java, .NET and Python; Vaadin, Redwood, React Native and IntelliJ.
- **`@NotNavigable` cruds no longer serve their record page** to a typed or bookmarked
  `/{id}` URL; it answers the not-found page.
- **`@Compact` on Redwood** (and on cruds/listings everywhere): dense `display="grid"` tables and
  Redwood's small-control density tokens; a `@Compact` crud now sets `CrudlDto.compact` and the
  high-density preset on its pages (Java, .NET, Python).
- **A crud mounted at the root (`@UI("")`) on Redwood** loaded "Not found": the shell's
  `__load__` bootstrap reached the crud as an action ("`__load__` not supported", logged as an
  ERROR) and the content load consumed `/` instead of `""`. `__load__` is now the route load for
  every view, a consumed `/` is the mount root, and the Redwood shell sends `""`.
- `@Autowired`/`@Inject` fields on view models Mateu instantiates are injected, as documented.
- The BOM manages the pre-rename artifact ids, so there is no second copy of Mateu on the classpath.
- The backend builds on JDK 26.

### Documentation, starters and demos
- **New Mateu project, everywhere**: IntelliJ **File › New › Project › Mateu**, VS Code **Mateu:
  New Project…** and the **`io.mateu:mateu-archetype`** Maven archetype (`-Dauthoring=code|yaml|static`)
  generate the same project from the same templates — the starters — via one description
  (`starters/generator/new-project.json`): authoring (code, YAML served by a backend, static YAML,
  code + YAML), runtime, renderer, sample, page templates, coordinates, latest release. Two new
  starters, `yaml` (no UI code) and `static` (no backend), are built and smoke-tested like the rest.
  Every starter and generated project ships an `AGENTS.md` plus a `CLAUDE.md` that imports it.

### Build and CI
- Actions pinned by SHA, least-privilege permissions, `--ignore-scripts`; aggregate checks
  `ci-ok`, `examples-ok`, `docs-ok`.

## [3.0-alpha.409] — 2026-10-10

More authoring kinds under `specs/ui/`, live reload, Mateu embedded in Visual Builder apps.

### Added
- **Authoring kinds under `specs/ui/`** (`@Experimental`): YAML permissions (access keys on routes,
  menus, fields and actions), translations (`${i18n.key}`, one file per locale), environments,
  field types (`types.yaml`, `fieldType:`, `tones`), sample data on sources (`sample:` /
  `sampleFile:`) and project settings (`type: Project`, `renderer: vaadin | redwood`).
- **Live reload** (`mateu.dev=true` / `MATEU_DEV=true`): an edited spec re-renders the open screen in
  place, keeping what was typed — all five adapters, .NET and Python; IntelliJ "Run Mateu App (Live)"
  and the VS Code equivalent.
- **Mateu embedded in Visual Builder apps**: the `<mateu-ui>` JET component, attached to the release
  as `mateu-ui-*.zip`.
- Redwood pattern gaps closed on the open renderers: per-archetype display options, GeneralOverview
  info slot, wizard drafts / skip / finish early / cancelable `beforeStepNavigate`, drawer "Save and
  next" and error banner, foldout summary, DataManagement docked panels, `RecordSwitcherSupplier`,
  section Add/Edit/View more, hero tone, `UICommand.announce`, SmartSearch pre-search content.

### Fixed
- Micronaut: the YAML translations bean was missing, so every YAML screen answered 500.
- Vaadin edit drawer: the record id reaches the server and typed values survive re-renders.
- CodeQL findings in the VS Code live launcher.

## [3.0-alpha.408] — 2026-10-10

Maven artifacts renamed to `mateu-*`; the public API is prepared for the beta.

### Breaking
- **Maven artifacts renamed to `mateu-*`**: `io.mateu:mvc-core` → `io.mateu:mateu-mvc`, `uidl` →
  `mateu-uidl`, `vaadin-lit` → `mateu-vaadin`, `annotation-processor-mvc` →
  `mateu-annotation-processor-mvc`… (full table in the migration guide). The old coordinates are
  published as relocation poms, so existing builds keep resolving with a warning.
- **No-op annotations removed** from `io.mateu.uidl.annotations` — nothing ever read them:
  `@Accordion`, `@AccordionPanel`, `@BaseRoute`, `@H1`…`@H5`, `@HorizontalLayout`, `@VerticalLayout`,
  `@SplitLayout`, `@Scroller`, `@Option`, `@RowAction`, `@State`, `@Tabs`. Each has a one-line
  replacement in the migration guide. `@BusinessComponent` now works (it was also unread): a
  field / no-arg method of a registered class holding a `Component` joins the business-component
  catalogue.

### Security
- Dependabot backlog: 93 of 102 alerts fixed; the rest documented in `SECURITY-DEPENDENCIES.md`.

### Added
- Shared **action catalogue** (`specs/ui/actions.yaml`) referenced from app shells, pages and flows;
  app shell `actions:` flows, widgets and header switches; visual editor: Redwood live canvas,
  route and action-id pickers.

### Public API
- **`@Experimental`** (`io.mateu.uidl.annotations`) marks API outside the stability promise — it may
  change in a minor release. Marked today: the AI assistant (`@AI`, `Chat`, the MCP wiring); the
  Figma contract is documented as experimental.
- **Name collisions pinned**: the simple names shared by two uidl packages (annotation ⇄ record
  pairs such as `@Badge`/`Badge`) are listed on the stability page with the explicit-import rule,
  and `NameCollisionsTest` fails on a new one. Removing the no-op annotations dropped seven of them
  (`HorizontalLayout`, `VerticalLayout`, `SplitLayout`, `Scroller`, `AccordionPanel`, `Option`,
  `State`); the empty `fluent.ActionType` enum went too.
- **Wire version check** in every first-party renderer (web/Vaadin, Redwood, React Native, IntelliJ):
  a server speaking another wire major gets one clear message instead of a broken screen.

### Build and CI
- CI builds the starters and demos against the commit being built, not the last release.

## [3.0-alpha.407] — 2026-10-10

GA readiness: nine work streams integrated. Read Migrating from alpha (a page of the pre-release docs) before upgrading.

### Breaking
- **CORS is off by default** on every adapter; allow origins with `mateu.cors.allowed-origins`.
- **The MCP endpoint is off by default**; `mateu.mcp.enabled=true`. Now also on the ports: .NET
  `MateuOptions.Mcp = true` / Python `add_mateu(..., mcp=True)` (or `MATEU_MCP_ENABLED=true` on
  both); a failing MCP tool call answers the error boundary's generic text + reference, never the
  raw exception.
- **`${secret.X}`** falls back only to the env var `MATEU_SECRET_X` (Java, .NET, Python).
- **RunJS is opt-in** (`<meta name="mateu-allow-run-js" content="true">`).
- **Quarkus** apps declare `quarkus-rest-jackson`; `quarkus-spring-di` is no longer brought in.
- The Spring bean `objectMapper` is now `mateuObjectMapper`.
- Python: CORS needs `cors_origins=[...]`; the distribution is **`mateu-ui`** on PyPI.

### Security
- An **error boundary** on every backend: `UserFacingException` messages are shown as written;
  anything else shows a generic message with a reference id, logged at ERROR under it.
- Proxied REST URLs are percent-encoded by position on every server and renderer.
- Strict CSP works: expressions run in Mateu's own sandboxed evaluator (no `new Function`).
- Server-sent URLs are checked (`javascript:` refused); token storage is configurable.

### Added
- `io.mateu:mateu-bom`; annotation processors are Gradle-incremental.
- SSE / LongTask on WebFlux, Quarkus and Helidon; client-log, asset caching, YAML mounts and the
  deep-link fallback on every adapter.
- A UI mount declares its home page: `home:` on `type: UI` (Java, .NET, Python).
- The client's own text in English and Spanish, chosen by `Translator.locale(…)` (`AppDto.locale`).
- Redwood renders every wire component type; chat panel, FABs, theme toggle, global search;
  reproducible ~5 MB jar that works at any mount path; `Map` takes `tileUrl`/`attribution`.
- .NET: net8.0 + net10.0, NuGet release job. Python: published to PyPI as `mateu-ui`, mypy-clean,
  split into modules, identity and secrets providers, Excel/PDF exports, embedded islands and more.
- IDE tooling: New › Mateu for every specs/ui file kind, Add Route…, a settings page and
  authentication in IntelliJ; the same in VS Code ("Mateu: New File…", "Mateu: Add Route…").

### Fixed
- .NET and Python primary buttons were sent as `"Primary"` and rendered as plain buttons.
- A nested `@Text`/`@Notice` read its state with an expression that evaluated as a subtraction.
- A dashboard `@Panel` holding a `Text` advertised twelve list actions nothing could trigger.
- A streamed action on the root view of a mount did nothing; LongTask steps no longer retitle the tab.
- The wire conformance corpus (25 cases) now matches exactly in Java, .NET and Python.

### Documentation, starters and demos
- **Starters**: `starters/` holds the smallest complete app on every runtime — Spring MVC, Spring
  WebFlux, Quarkus, Micronaut, Helidon MP, ASP.NET Core (C#) and FastAPI (Python). CI compiles the
  Java ones against each commit, boots them and loads their CRUD. The quickstart is the Spring MVC
  starter, file for file.
- **Demos**: every demo takes the Mateu version from a `mateu.version` property; the "start here"
  demos default to the latest release, the showcase demos to the local snapshot. All demos are on
  Spring Boot 4 / Java 21 and have distinct ports. CI compiles every demo against each commit.
- **Docs site**: built on every PR with a broken-link check, deployed from `master` and on every
  release. Every `AutoCrud` snippet now compiles (`store()` is mandatory). New pages: Stability &
  versioning, Migrating from alpha, Deploy to production.
- `CONTRIBUTING.md`, `SECURITY.md` (private reporting through GitHub Security Advisories), a pull
  request template and `CODEOWNERS`.

## [3.0-alpha.406] — 2026-10-10

Licensing for GA.

- The Apache-2.0 web bundle (`vaadin-lit`) no longer ships any Vaadin commercial component.
- CI fails the build when a bundled frontend package is not under an approved licence.
- Redwood: the starter files were rewritten as Mateu code; neutral branding by default.

## [3.0-alpha.405] — 2026-10-10

Redwood renderer: OPERA Cloud-like PMS parity, and the features it needed everywhere.

### Added
- **Drag rows to a destination** — `@DragRows` on a listing + `DropZone`.
- **Hover details** — `Popover` with a hover trigger, and `@Tooltip` on listing cells.
- **Action panel** ("I want to…"), **matrix grid**, **card menus** (`@Menu(display = cards)`).
- **Calendar** day / week / month / list views, per-date cells and clickable dates.
- **Keyboard access keys** (`@App(accessKeys = true)`), and `@Action(shortcut)` on Redwood.
- **Map** with markers (`Map.markers` + `markerActionId`) on Java, Vaadin, Redwood, React Native,
  IntelliJ, .NET and Python.
- **Reorderable dashboard tiles** (`ResponsiveGrid.reorderable`), also on .NET and Python.
- A wizard completion action that streams (`LongTask`) lands on the result step.
- Redwood: rich text (Markdown), Gantt, fluent Grid, images/avatars/galleries, dashboards and charts
  on any page, notification bell and undoable toasts, periodic refresh.
- Row tones (`@RowStatus`) and listing exports on `AutoCrud`; also on .NET and Python listings.
- `PlanningBoard` (Room Diary): attribute columns, icons, hover summary, resize, double click,
  range selection.
- Redwood: listings with groups/subtotals/totals, column chooser and saved views; client-side rules
  and dependent fields; more field types (radio, multi-select, money, file, image, signature,
  camera); master-detail and split layouts.

### Changed
- **Enum constants are labelled by their name humanized** (`OUT_OF_STOCK` → "Out of stock"), not the
  raw constant.
- A view advertises only the tree action ids it can actually run.

### Fixed
- Redwood: rich text sanitised by the right function; rule selectors fully escaped; only safe schemes
  as a capture image `src`; a finished guided process says so.
- The `vaadin-lit` jar no longer ships stale build files (including Highcharts).

## [3.0-alpha.404] — 2026-10-09

- Visual editor: **Tidy** (fixed-rule structure clean-ups), the **board** (every screen and the flow
  between them) and play mode, design notes on any component, desktop/tablet/phone widths.

## [3.0-alpha.403] — 2026-10-09

- Visual editor: share links (`#mateuz=`), an agent guide, palette cards with real Vaadin and
  Redwood thumbnails, and a look selector.

## [3.0-alpha.402] — 2026-10-07

- **Not-found page**: a route whose record does not exist (a `NoSuchElementException` while the
  route loads) answers a `NotFound` component instead of an error.
- WebFlux: a UI's own sub-route beats the root UI's deep route. WebFlux, Quarkus and Helidon: a deep
  route answers the index instead of a 404.
- Publishing: Maven pinned to 3.9.16 (3.10.0 broke the Central bundle).

## [3.0-alpha.401] — 2026-10-06

- Vaadin: the generated accent strip tiles without a seam.

## [3.0-alpha.400] — 2026-10-06

- Vaadin: `@App(accentColor)` alone gets a generated Redwood-style accent strip.

[Unreleased]: https://github.com/miguelperezcolom/mateu/compare/v3.0-alpha.425...HEAD
[3.0-alpha.425]: https://github.com/miguelperezcolom/mateu/releases/tag/v3.0-alpha.425
[3.0-alpha.424]: https://github.com/miguelperezcolom/mateu/releases/tag/v3.0-alpha.424
[3.0-alpha.423]: https://github.com/miguelperezcolom/mateu/releases/tag/v3.0-alpha.423
[3.0-alpha.422]: https://github.com/miguelperezcolom/mateu/releases/tag/v3.0-alpha.422
[3.0-alpha.421]: https://github.com/miguelperezcolom/mateu/releases/tag/v3.0-alpha.421
[3.0-alpha.420]: https://github.com/miguelperezcolom/mateu/releases/tag/v3.0-alpha.420
[3.0-alpha.419]: https://github.com/miguelperezcolom/mateu/releases/tag/v3.0-alpha.419
[3.0-alpha.418]: https://github.com/miguelperezcolom/mateu/releases/tag/v3.0-alpha.418
[3.0-alpha.417]: https://github.com/miguelperezcolom/mateu/releases/tag/v3.0-alpha.417
[3.0-alpha.416]: https://github.com/miguelperezcolom/mateu/releases/tag/v3.0-alpha.416
[3.0-alpha.415]: https://github.com/miguelperezcolom/mateu/releases/tag/v3.0-alpha.415
[3.0-alpha.414]: https://github.com/miguelperezcolom/mateu/releases/tag/v3.0-alpha.414
[3.0-alpha.413]: https://github.com/miguelperezcolom/mateu/releases/tag/v3.0-alpha.413
[3.0-alpha.412]: https://github.com/miguelperezcolom/mateu/releases/tag/v3.0-alpha.412
[3.0-alpha.411]: https://github.com/miguelperezcolom/mateu/releases/tag/v3.0-alpha.411
[3.0-alpha.410]: https://github.com/miguelperezcolom/mateu/releases/tag/v3.0-alpha.410
[3.0-alpha.409]: https://github.com/miguelperezcolom/mateu/releases/tag/v3.0-alpha.409
[3.0-alpha.408]: https://github.com/miguelperezcolom/mateu/releases/tag/v3.0-alpha.408
[3.0-alpha.407]: https://github.com/miguelperezcolom/mateu/releases/tag/v3.0-alpha.407
[3.0-alpha.406]: https://github.com/miguelperezcolom/mateu/releases/tag/v3.0-alpha.406
[3.0-alpha.405]: https://github.com/miguelperezcolom/mateu/releases/tag/v3.0-alpha.405
[3.0-alpha.404]: https://github.com/miguelperezcolom/mateu/releases/tag/v3.0-alpha.404
[3.0-alpha.403]: https://github.com/miguelperezcolom/mateu/releases/tag/v3.0-alpha.403
[3.0-alpha.402]: https://github.com/miguelperezcolom/mateu/releases/tag/v3.0-alpha.402
[3.0-alpha.401]: https://github.com/miguelperezcolom/mateu/releases/tag/v3.0-alpha.401
[3.0-alpha.400]: https://github.com/miguelperezcolom/mateu/releases/tag/v3.0-alpha.400
