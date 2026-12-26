---
title: Parts that load after the page
description: Draw the page at once and let a slow part — a figure, a rating, a list, a column of a listing — fill in when its service answers.
---

**Status:** 🧪 Experimental in 3.5 (`@Experimental`): Java on Spring Boot with Spring MVC, and the
Vaadin renderer (Lumo and Aura). Its keys and behaviour may still change in a minor release.

## Intent

Show the page at once, even when part of it comes from a slow service.

## Problem

A page that waits for its slowest service before it is drawn feels slow as a whole: a customer page
waits for the credit rating, a list of orders waits for the name of every customer. The user sees
nothing until the last answer arrives, and one service that fails takes the whole page with it.

## Solution

Mark the slow part with `load`. The page is drawn at once without it. The part keeps its place and
shows a placeholder, then its content when its service answers. Each part loads on its own, so one
that fails shows its own error and the rest of the page stays as it is.

![A form drawn at once: the Person part and the Name and Notes fields it fills are still loading](/images/docs/ux-patterns/parts-load-later-page.png)

### Where it goes

- **In Java**, `@Load` on a field of a page: it is that field that loads, or the component the
  field holds. On a field of a listing's row, it is the column that loads.
- **A whole section**: `@Load(section = true)` on a field inside a `@Section`. The section's title
  is drawn at once and the placeholder takes the place of its body.
- **In YAML**, `load:` on any component, and on a column of a listing.

The part's id is what the value is filled under when you name nothing else. With `@Load` on a
field that holds a component, the part's id is the field's name; the component's own id counts only
when the load is on the component itself.

### The two ways to fill it

- **A REST source**: a `source` from the [REST source catalogue](/concepts/data-sources/), or a
  `url`. The browser calls it, or the Mateu server does, with `proxy = true`. When the server
  calls it, its url, headers and body can read `${state.<path>}`, `${row.<path>}` (in a column),
  `${ids}` (in a batch) and `${secret.<name>}` (from the server's secrets); anything else is
  refused. None of these variables says who the user is. `${state…}` is what the browser sent.
  `${row…}` and `${ids}` are the server's own values when the server reads the listing's rows, and
  the browser's when the browser fetches them. The service mustn't take any of them as proof of who
  asks or of what they may see. Anybody who can call the application can ask for the data of a
  proxied source, unless the class that has the part carries a role. If the data isn't for
  everybody, use a method that calls your use case. `resultPath` says where the value is in the
  answer, and `into` names the state keys it fills (by default, the part's id).

  For example, a list of orders where each user sees only their own, and an order's form with a
  part that loads the invoice total. Not this:

  ```java
  @Load(url = "/api/orders/${state.id}/invoice", proxy = true, resultPath = "total", into = "invoiceTotal")
  public String invoiceTotal;
  ```

  The id is what the browser sent, no method of yours runs, and the service can't tell whether the
  order belongs to the user. The list's own check of the record (its `edit(id)`) doesn't protect what
  a proxied source returns, and neither does the list hiding other users' orders. Instead:

  ```java
  @Load(action = "loadInvoice", into = "invoiceTotal")
  public String invoiceTotal;

  @Button
  public void loadInvoice() {
    invoiceTotal = invoices.totalFor(id);   // your use case: answers only for the user's own orders
  }
  ```

- **An action of the page**: `action = "..."` names a method of the page; what it leaves in the
  state fills `into`.

### Example

In Java, a page with a figure from a REST source, called by the Mateu server, and a section that
an action of the page fills:

```java
@UI("/stay")
@Title("Stay")
public class StayPage {

  public String id;   // the guest on screen

  @Section("Figures")
  @ReadOnly
  @Load(url = "/api/figures", proxy = true, resultPath = "total")
  public String total;

  @Section("Stay")
  @Load(action = "loadStay", into = {"arrival", "nights"}, section = true, reloadAfter = "save")
  public String arrival;

  public String nights;

  @Button
  public void loadStay() {
    var stay = stays.forGuest(id);   // your use case: refuses a guest this user may not see
    arrival = stay.arrival();
    nights = stay.nights();
  }

  @Button
  public Message save() {
    return new Message("Saved");
  }
}
```

In YAML, a customer page with three panels. Each one fills in when its service answers:

```yaml
title: Customer
pageType: form
layout:
  type: VerticalLayout
  content:
    - type: Text
      text: "Customer 3 — the page is drawn at once; each panel fills in when its service answers."
    - type: HorizontalLayout
      content:
        - type: VerticalLayout
          id: profile
          load: {source: {url: 'https://api.example.com/customers/3'}, resultPath: name, into: [customerName]}
          content:
            - {type: Text, text: 'Profile'}
            - {type: Text, text: '${state.customerName}'}
        - type: VerticalLayout
          id: rating
          load: {source: {url: 'https://api.example.com/ratings/3'}, resultPath: rating, into: [creditRating]}
          content:
            - {type: Text, text: 'Credit rating'}
            - {type: Text, text: '${state.creditRating}'}
        - type: VerticalLayout
          id: partner
          load: {source: {url: 'https://api.example.com/ratings/7'}, resultPath: rating, into: [partnerRating]}
          content:
            - {type: Text, text: 'Partner rating'}
            - {type: Text, text: '${state.partnerRating}'}
```

## What the user sees

- The page's title and the parts' labels at once.
- A skeleton only where the values go. It appears after 400 ms, so a quick answer does not flicker.
- A field elsewhere on the page that a part fills shows its label and a skeleton while the part
  loads, and can't be typed into until it has answered.
- When a part loads again, its fields stay as they are, and what the user has typed is never
  overwritten by the answer, as long as it is the same record. A button that brings another record
  loads its parts again, and what was typed for the previous record is not kept.
- At most four parts and loaded columns load at the same time on a page; the rest wait their turn.
- A part that fails shows its error under its title, with **Retry**. One the user may not see
  shows "Not available.".
- A page that is out of date (the server restarted, or the page is too old) offers **Reload**.
- A loaded column fills in row by row. A cell that fails shows "—" with ↻ to retry it.

![One panel failed, with Retry; the other two are filled](/images/docs/ux-patterns/parts-load-later-failed.png)

### Options

| Key | What it does |
|---|---|
| `on: shown` | Load the part only when it is scrolled into view (default: right after the page is drawn) |
| `placeholder` | `skeleton` (default), `spinner` or `none` |
| `placeholderCount` | How many lines, cards or rows the skeleton draws (default: by the part's shape) |
| `reloadAfter: [actionId]` | Load the part again after one of these actions succeeds |

## Columns

A column of a listing loads in one of two ways:

- **One call per row on screen**: the source reads the row, as `${row.customerId}`.
- **One call per page**: a batch, whose source reads the page's keys as `${ids}`. `batchRowKey`
  names the field of the row that is sent, and `batchKey` the field of each answer that matches it.

In Java, `@Load` on a field of the listing's row:

```java
public record Order(
    String id,
    String customerId,
    @Load(url = "/api/customers/${row.customerId}", proxy = true, valuePath = "name")
        String customer,
    @Load(url = "/api/customers?ids=${ids}", proxy = true,
          batchKey = "id", batchRowKey = "customerId", valuePath = "city")
        String city) {}
```

In YAML, `load:` on a column:

```yaml
type: Listing
id: orders
title: Orders
rowsSource: {url: 'https://api.example.com/orders', itemsPath: items}
columns:
  - {type: GridColumn, id: id, label: Order}
  - {type: GridColumn, id: total, label: Total}
  - type: GridColumn
    id: customerName
    label: Customer
    load: {source: {url: 'https://api.example.com/customers/${row.customerId}', valuePath: name}}
```

![The listing drawn at once, its Customer and City columns still loading](/images/docs/ux-patterns/parts-load-later-column.png)

A loaded cell is shown, not edited. In rows edited in place, the other cells of the row stay
editable while it loads, and the row can be saved.

## Saving a page with parts that load later

- A save that validates the form waits for the parts it needs: the editable parts of the page, and
  any part that fills an editable field of the form. A part that hasn't started yet is asked for
  first. Meanwhile the button shows a spinner. The save is sent once those parts have answered,
  with their values.
- If one of them failed, the save is refused: "<label> couldn't be loaded: retry it before
  saving."
- The server checks again, on the form being saved, in the mode it is saved in.
- A part with no id, or with the same id as another part, blocks the save. The error shows in the
  part's place.
- A read-only value that a part filled comes from the browser like any other value. An action that
  depends on it must work it out again on the server, not trust it.
- On a new record (no id yet; a `long id` of 0 counts as none), a button pressed while another
  action of the page is running waits for it, and shows that it is busy. It is then sent with the id
  the first save gave, so a second Save updates the record instead of creating it twice. If the page
  changed meanwhile (another record or view), it isn't sent: "Not sent: the page changed while it
  waited. Press it again if you still want it." If the first action failed, it isn't sent either,
  and you see that action's error. Cancel and Back never wait. A double-clicked Save sends one save.
- A page whose buttons empty a value that a part loaded needs an id field. Without one, or on a
  new record that isn't saved yet, Mateu can't tell an emptied value from another record whose part
  hasn't loaded, so it loads the value again. You see it come back before you save, and no blank is
  written into another record.
- If a button moves to another record in place, give the page an id (a field `id`, `@PrimaryKey` or
  `Identifiable`), or name the button in the part's `reloadAfter` (see [Options](#options)). Without
  either, the part keeps what it loaded for the first record. On a page without an id, Mateu writes a `load_may_be_stale`
  line in the log when a button changed the page's values but a field that a part filled, and that
  the user can edit, kept its value. It's a hint: the button may not have moved to another record.
  It covers parts declared with `@Load`, or in YAML with `into`.

### Auto-save

- An auto-save (`@AutoSave`) waits for the same parts as a Save, and then sends what the form
  holds.
- If one of those parts failed or timed out, nothing is sent. What was typed stays on the screen, and it is
  saved by itself once Retry loads the part.
- If one of those parts isn't available to the user (it is refused with 403), nothing is saved, and the form
  says so in place, with the reason.

To avoid that last case, hide the part from whoever can't have it, with a role on the field and on
the method that fills it. It is then neither asked for nor waited for, and Save and auto-save work:

```java
@EyesOnly(roles = "finance")
@Load(action = "loadMargin")
public String margin;

@Button
@EyesOnly(roles = "finance")
public void loadMargin() {
  margin = orders.marginOf(id);   // your use case: checks who may have it
}
```

- If the part fills other fields (`into`), put the role on those fields too when the user mustn't
  see them. A role on the part alone leaves them on the form.
- The role chooses what is shown. The use case still has to check who may have the value
  ([who secures what](/deploy/who-secures-what/)).

## Who may load what

A part that loads later is checked like any button of its view: by a role on its class and on
the part, and, when a method fills it, on that method. No stricter and no looser.

- **A method fills it**: the method receives the id and the state as the browser sent them, so it
  should ask a use case that checks whether the user may have that record, as `stays.forGuest(id)`
  does in the example above.
- **A REST source fills it**: there is no method of yours to ask.
  - When the browser calls the source itself, Mateu checks nothing on the way. The service checks
    the user, as it does for any call from the browser.
  - When the Mateu server calls it (`proxy = true`), the call doesn't say who the user is, so the
    service can't check it. Anybody who can call the application can ask for that data, unless the
    class that has the part carries a role. If the data isn't for everybody, load it with a method
    (`action = "..."`) that calls your use case, and check the user there.

Your backend authorizes reading too: Mateu's roles only choose what is shown.

The role of a page or a list doesn't protect the form of a list that only your code puts on screen.
Put the role on the form's class, or check the user in the method. A proxied source has no method,
and its call doesn't say who the user is: without a role on the form's class, anybody who can call
the application can ask for its data.

The form of a list that a button shows on another page loads its parts like any other view. If that
list is closed to the user, it doesn't.

The role of a list doesn't reach its forms when the list declares them as `Object`. Put the role
on the form's class. Mateu warns about it in the log at startup, and again, more strongly, when
such a form without a role loads from a proxied source.

A load fills fields of the page, and the rules of those fields still hold:

- A user who may change none of a load's fields doesn't get that load. The part stays, and the
  stored values of those fields are kept on save.
- A user who may change some of a load's fields but not others doesn't get that load, and can't
  save the page: "<part> isn't available to you, so this can't be saved. Cancel to leave without
  saving."

The validator warns about a load that mixes fields with different rules (`load_mixes_access`).
Fill those fields with an action instead.

![Save refused for a user who may not use one of the parts](/images/docs/ux-patterns/parts-load-later-save-refused.png)

## What doesn't load later in 3.5

- **Overlays an action returns**: a part in a dialog or drawer that an action returned doesn't load
  if it goes through the Mateu server (a proxied source or an action). It shows "Not available.",
  and a form there can't be saved. A source the browser calls directly does load. The create and
  edit forms of cruds and listings do load, in a drawer too.
- **Columns of a grid field inside a form**: they stay blank.
- **Loaded columns**:
  - they can't be sorted, filtered, grouped or totalled (the validator reports an error);
  - they are not exported;
  - their source can't be an action of the page.
- **Batches**: a batch holds at most `mateu.listing.max-page-size` rows (500 by default).


## Other renderers, servers and API callers

In 3.5, `load` works in the Vaadin renderer (Lumo and Aura). Every other renderer (Primer, Salesforce
Lightning, SAP Fiori, React Native, Redwood, IntelliJ, and apps older than 3.5), the Mateu MCP
tools and other API callers get this instead:

- A part that loads later shows "This part isn't available in this version of the app yet.", and
  the rest of the page is shown.
- If a load fills a field of a form, or the part holds fields, the whole form is replaced by that
  notice, its buttons included. Saving such a form is refused with the same text, so nothing is
  saved blank. MCP clients get this refusal too.
- The one exception is a crud or an editable view in view mode: there only the part is replaced.
- A loaded column shows its title, with empty cells, and one notice with the listing: "<column>
  isn't available in this version of the app yet."

If you need such a page on another renderer, wait for that renderer to support `load`.

## See also

- [Empty states and skeletons](/ux-patterns/empty-states-and-skeletons/)
- [REST source catalogue](/concepts/data-sources/)
- [Features by server and renderer](/reference/parity/)
