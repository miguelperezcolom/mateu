# The rules

<!-- Generated from doc/src/content/docs/ux-patterns/ux-rules.md by scripts/sync-ux-rules.mjs. Edit that page. -->

**Yes** means the screen passes. Cite the id in the finding. The source of each rule, how it is
checked and which manual wins are in `https://mateu.io/ux-patterns/ux-rules/`.

Look at the whole screen first (`SCR`), then go layer by layer, with a verdict for each: information
architecture (`IA`), UX (the groups about parts and tasks) and graphic design (`GD`).

## The whole screen

| Id | Is this true of the screen? | Good | Bad |
|---|---|---|---|
| SCR-01 | Within five seconds, a newcomer can say what the screen is for. | The title and the first lines name the work: "Orders to confirm", with the orders under it. | A title that is the name of a class, or a page of fields with nothing that says whose they are. |
| SCR-02 | The most important thing is what the eye meets first. | Blur your eyes: the title, the key figure or the rows still stand out. | Everything has the same weight, or a toolbar or a decoration is the loudest thing. |
| SCR-03 | The next thing to do is obvious, and at most one action is the primary one. | One filled button with a clear verb; the rest are quieter. | Five equal buttons, or two filled ones competing. |
| SCR-04 | Fields and columns come in the order the work needs. | What identifies the record first, then what is decided on, then the details. | Alphabetical order, database order, or the city three fields away from the postcode. |
| SCR-05 | Things that belong together are close, and groups are clearly apart. | The gap between groups is larger than the gap inside them, and the same everywhere. | An even rain of fields, or a label as close to the field above as to its own. |
| SCR-06 | Labels use the words of the people who work with it. | "Arrival", "Amount due". | "Arrival dt", "PENDING_REVIEW", "customerId", or a label that repeats the entity on every field. |
| SCR-07 | Everything on the screen earns its place. | Each block tells the user something new. | An empty card, a column with the same value in every row, the title shown twice, a section holding one field. |
| SCR-08 | The pattern suits the task. | A list to compare records, a form to change one, a wizard for a rare task with several steps. | A wizard for three fields, cards for rows that must be compared, a dashboard of links. |
| SCR-09 | Edges line up. | Title, toolbar, filters and content share the same left edge; fields share theirs. | Each block starts at a slightly different place. |
| SCR-10 | The density fits the work. | Many rows in view for someone who scans hundreds; room to read for someone who decides on one. | Five rows on a large monitor, or a form where nothing can breathe. |
| SCR-11 | The width is well used. | Tables take what they need; text and short forms stop at a readable width. | A two-digit field a metre wide, or a wide table squeezed beside empty space. |
| SCR-12 | Nothing is stranded or out of scale. | Blocks balance; the last row of fields or tiles looks intended. | One tile alone on a row, a giant icon, a lone button far from what it acts on. |
| SCR-13 | Size and colour are few, and each means something. | Up to three text sizes; colour marks status or the main action. | Six sizes, or badges in five colours for values that are all normal. |
| SCR-14 | It still holds with real data. | A long name, 500 rows, a missing value and a large amount all look right. | It was only good with three tidy rows. |
| SCR-15 | It looks like the rest of the app and like a well-made app of its design system. | Same header, same place for actions, same words for the same thing. | Each screen looks like the work of a different team. |

## Information architecture

| Id | Is this true? |
|---|---|
| IA-01 | The screen has one main task, and it can be said in one sentence that starts with a verb. |
| IA-02 | Pages and menu entries are the things people work with (bookings, invoices), named as they name them, not tables or modules of the system. |
| IA-03 | The header of a record says who it is, what state it is in and what is wrong with it, if anything, with three to five key figures and the actions; nothing else. |
| IA-04 | Tabs come in the order of how often they are used; the first one, open by default, is where the main task is done, not a "General" tab. |
| IA-05 | What has to be compared or used together is on the same tab, and nothing critical is only in a tab that is closed at first. |
| IA-06 | The attributes were ranked, and the rank decides where each one goes: title, key figure, first columns, last columns, detail, or hidden. |
| IA-07 | Every related record that has a page of its own can be opened from here. |
| IA-08 | There are no dead ends: every screen offers a next step or a way on, besides the browser's Back. |
| IA-09 | Each action sits with the thing it acts on: the record's in its header, a row's in its row, a selection's in the bulk bar. |
| IA-10 | Frequent actions are in view; rare ones are under "More", and the menu does not hide the one people came for. |
| IA-11 | A tab or a menu entry whose content needs attention says so, with a count or a warning, before it is opened. |
| IA-12 | A tab, link or menu entry has a name that lets people predict what is behind it, in one or two words when it can. |
| IA-13 | The same object looks and works the same wherever it appears: same name, same way to open it, same actions, same colours for its states. |
| IA-14 | The most frequent task takes the fewest steps. |

## Listing and filters

| Id | Is this true? |
|---|---|
| LST-01 | The first column is a name or code people recognise, not a technical id. |
| LST-02 | The columns in view are the ones needed to choose a row; the others can be added. |
| LST-03 | Numbers are aligned to the right, and every heading is aligned with its values. |
| LST-04 | Dates, amounts, states and yes/no values are written for people, in their locale, never as stored. |
| LST-05 | It is visible that the list is filtered and by what, and each filter can be removed on its own. |
| LST-06 | Opening a record and coming back finds the list as it was: filters, order and page. |
| LST-07 | Typing in the search box what a row shows finds that row. |
| LST-08 | Sorting by a heading sorts the whole collection, not just the page in view. |
| LST-09 | A value that does not fit leaves the other columns in place, and it can still be read in full. |
| LST-10 | A row opens its record with a click and with Enter, and its own actions are in view without scrolling sideways. |
| LST-11 | Headings stay in view while the rows scroll, and a wide table scrolls inside its own area, never the page. |

## Record view

| Id | Is this true? |
|---|---|
| REC-01 | The title names this record ("Order 1042"), not only its type. |
| REC-02 | The header holds the few facts people look for first (five at most, four on Redwood), the status among them. |
| REC-03 | Read-only values look like values, not like fields that refuse to be edited. |
| REC-04 | A long record is split into named sections or tabs that can be reached directly. |
| REC-05 | A record opened from its list has previous and next, and a clear way back. |
| REC-06 | In a list with its detail beside it, the chosen row stays marked and the detail is titled after it; on a phone one is shown at a time, with a way back. |

## Create and edit forms

| Id | Is this true? |
|---|---|
| FRM-01 | Every field has a visible label that stays when you type; a placeholder is not its label. |
| FRM-02 | You can tell which fields are required before saving, and the mark is the same on every form. |
| FRM-03 | The width of a field suggests what goes in it. |
| FRM-04 | The order in which to fill the fields is obvious, also with several columns. |
| FRM-05 | A form that does not fit on one screen is divided into groups with a heading. |
| FRM-06 | A rejected save says what is wrong next to each field, and takes you to the first one, even inside another tab. |
| FRM-07 | Each error says how to fix it, without blame or jargon ("Enter an arrival date", not "Invalid value"). |
| FRM-08 | A rejected or failed save keeps everything that was typed. |
| FRM-09 | Nothing is marked as wrong before the user has finished with it. |
| FRM-10 | Save can be pressed while something is missing, and the answer says what. |
| FRM-11 | There is one Save, it covers everything on the screen, and pressing it twice saves once. |
| FRM-12 | Leaving with unsaved changes asks first; leaving without changes does not. |
| FRM-13 | If someone else changed the record, the save says so and lets the user choose. |
| FRM-14 | What the app already knows is filled in, not asked again. |

## Wizard

| Id | Is this true? |
|---|---|
| WIZ-01 | It is a wizard because the task is rare, or has steps that depend on each other; otherwise it is a form. |
| WIZ-02 | The steps have names, and you can see which one you are in and how many are left. |
| WIZ-03 | Going back keeps what was typed, with the Back button and with the browser's. |
| WIZ-04 | A refused step says why, and one click continues once it is fixed. |
| WIZ-05 | The last button says what it does ("Create order"), not "Next" or "OK". |
| WIZ-06 | If the result is hard to undo, the answers can be reviewed and changed before committing. |
| WIZ-07 | Leaving halfway asks, or keeps a draft. |
| WIZ-08 | It ends by saying what happened and where to go next. |

## Dashboard

| Id | Is this true? |
|---|---|
| DSH-01 | It answers its main question at a glance, with the most important figure at the top. |
| DSH-02 | Every figure says what it measures, in what unit and over what period. |
| DSH-03 | Values to compare are drawn as lengths or positions (bars, lines), not as areas or angles. |
| DSH-04 | A series has the same colour in every chart, and can be told apart without colour. |
| DSH-05 | A figure that calls for action leads to the records behind it. |

## Navigation and shell

| Id | Is this true? |
|---|---|
| NAV-01 | The menu marks where you are, and only there. |
| NAV-02 | On a wide window the main menu is in view, not behind a button. |
| NAV-03 | Menu entries are short, start with different words and name things people look for. |
| NAV-04 | Each screen has its own address: reloading it or sending the link lands in the same place. |
| NAV-05 | The browser's Back returns to the previous screen. |
| NAV-06 | Below the first level, a trail shows the levels above by name; the current page is last and is not a link. |
| NAV-07 | The browser tab names the screen, so several open tabs can be told apart. |
| NAV-08 | People who use it all day have a faster way: search, shortcuts, saved views. |
| NAV-09 | A menu entry that opens a submenu says so: it carries an arrow, and an entry that goes straight to a page does not. |
| NAV-10 | A dialog or a drawer never opens another form over itself; only a short question, such as whether to discard changes, may stand on top. |

## Messages and errors

| Id | Is this true? |
|---|---|
| MSG-01 | After every action you can tell that it worked. |
| MSG-02 | It is said once, in one place, and not at all if the screen already shows it. |
| MSG-03 | A message is as prominent as the problem: by the field, in the section, or over the page. |
| MSG-04 | Errors and messages with a button stay until the user closes them. |
| MSG-05 | An unexpected error is explained in plain words, with a reference to report; no code, no stack trace. |
| MSG-06 | The kind of message and the status of a record are given in words or with an icon, not only with colour. |
| MSG-07 | A toast does not cover what the user needs next, and no more than three pile up. |

## Empty, loading and error states

| Id | Is this true? |
|---|---|
| STA-01 | While data is on its way the screen says it is loading, never that there is nothing. |
| STA-02 | "Nothing created yet", "nothing matches your search" and "you have no access" are told apart. |
| STA-03 | An empty screen offers the next step: create the first one, or clear the filters. |
| STA-04 | A control shows at once that it was pressed, and a wait shows one indicator, not two. |
| STA-05 | Work longer than ten seconds shows how far it is, and can be left running or cancelled. |
| STA-06 | What fails to load says so in its place and offers a retry; the rest of the screen works. |
| STA-07 | The loading placeholder has the shape of what is coming, so nothing jumps. |
| STA-08 | A record that does not exist is named as missing, with a way back to its list. |

## Bulk and destructive actions

| Id | Is this true? |
|---|---|
| ACT-01 | An action that needs a selection is disabled without one, and says why. |
| ACT-02 | The number of selected rows is shown, and the selection can be cleared in one go. |
| ACT-03 | "Select all" says whether it means this page or every result. |
| ACT-04 | A destructive action looks different from the safe ones and never takes the focus by itself. |
| ACT-05 | The confirmation says what will happen and to which or how many records. |
| ACT-06 | Its buttons say what they do ("Delete", "Keep"), not "Yes" and "No". |
| ACT-07 | Everyday actions do not ask for confirmation; what can be restored offers Undo. |
| ACT-08 | Afterwards the user is back in the list, with the same filters, and told how many were changed. |

## Accessibility and keyboard

| Id | Is this true? |
|---|---|
| A11Y-01 | Text has enough contrast (4.5:1, or 3:1 when large) in every theme. |
| A11Y-02 | Field borders, icons and chart marks have 3:1 against what is around them. |
| A11Y-03 | Everything the mouse can do, the keyboard can do too, dragging included. |
| A11Y-04 | You can always see where the focus is, and nothing covers it. |
| A11Y-05 | Tab follows the reading order, and the first stop can skip to the content. |
| A11Y-06 | Every control, image and chart has a name that says what it is. |
| A11Y-07 | A dialog or drawer takes the focus, keeps it, closes with Escape and gives it back. |
| A11Y-08 | What changes without moving the focus is announced. |
| A11Y-09 | What you press measures at least 24 by 24 pixels, or has that room around it. |
| A11Y-10 | At 390 pixels wide, or with large zoom, nothing is cut or hidden and the page does not scroll sideways. |

## Graphic design

| Id | Is this true? |
|---|---|
| GD-01 | With the screenshot blurred, the title, the key figures and the main action still stand out, and nothing less important does. |
| GD-02 | Every text size belongs to the design system's scale, and a screen uses few of them: about three, small labels apart. |
| GD-03 | Every gap is a step of one spacing scale, and gaps of the same kind are equal. |
| GD-04 | There is one left edge: title, tabs, toolbar, table and fields start on it, or on one clear indent. |
| GD-05 | Figures in a column are aligned to the right and all their digits have the same width (tabular figures), with the same number of decimals. |
| GD-06 | Every figure shows its unit or currency, in the cell or in the heading. |
| GD-07 | Colour always means something, status or the main action, and what is normal has none. |
| GD-08 | Nothing is said with colour alone: a word, an icon or a shape says it too. |
| GD-09 | The density is that of a tool used all day: rows and fields are compact with a mouse, and larger where people touch the screen. |
| GD-10 | Space separates the groups; a border or a box is there only when space is not enough, and never a box inside a box. |
| GD-11 | All the icons come from one set, in one size for each use, and have a label unless everybody knows them. |
| GD-12 | It was looked at in light and in dark, when the renderer has both, and reads equally well: no surface left in the other theme. |
| GD-13 | Empty space looks intended: it separates or frames something, and does not look like something failed to load. |
| GD-14 | Labels are quieter than their values, and secondary text is quieter than the main text but still readable. |
| GD-15 | A badge marks the exception: when most rows carry the same one, it is plain text. |
| GD-16 | No card, row or event has a coloured bar on its edge: a colour with a meaning is a soft background or a dot beside the text. Only the selected one may carry a mark. |
