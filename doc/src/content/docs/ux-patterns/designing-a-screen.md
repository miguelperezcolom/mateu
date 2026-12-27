---
title: Designing a screen
description: "How to work out a good screen in three layers, in order: what it is about and where each thing goes, how it is used, and how it looks. With a booking record page worked out from the first question to the Mateu code."
---

**Status:** ✅ Guide. Everything in the example runs on Mateu 3.3.

## Intent

Mateu draws the screen, but you decide what is on it. This page is a way to decide it, in three
layers. Work them **in this order**, because each one rests on the one before:

| Layer | The question | What you get | Rules |
|---|---|---|---|
| 1. **Information architecture** | What is this screen about, who uses it, and where does each thing go? | A table of objects, relationships, actions and attributes | [`IA`](/ux-patterns/ux-rules/#information-architecture) |
| 2. **UX** | Can people do their work here quickly and without mistakes? | A pattern, and how it behaves | [the rules for each part](/ux-patterns/ux-rules/) |
| 3. **Graphic design** | Does it look good, and does the look help? | A short list of corrections | [`GD`](/ux-patterns/ux-rules/#graphic-design) |

A good look does not save a screen about the wrong thing. If a screen feels wrong and you cannot say
why, go back to the first layer: that is usually where it broke.

## 1. Information architecture

### Who does what, and how often

Before any object, write down the roles that open the screen and what they come to do, with how often.
A rough guess is enough to start; correct it by asking or watching the people who do the work.

The most frequent task decides the **first tab**, the **main action** and the **default columns**.
Something done twice a year can take three clicks.

### ORCA: objects, relationships, calls to action, attributes

[Object-Oriented UX](https://www.ooux.com/what-is-ooux), by Sophia Prater, starts from the things
people work with instead of from the screens or the functions. Its process is called **ORCA**, after
its four steps. Her article
[Object-Oriented UX](https://alistapart.com/article/object-oriented-ux/) explains the idea in full.
In short, and adapted to a business application:

1. **Objects.** Underline the nouns in what people say: *booking*, *passenger*, *invoice*. An object
   has instances, and people look for one by name. A list or a report of objects is not an object.
2. **Relationships.** For each object, what does it contain and what does it belong to? How many: one,
   a few, hundreds?
3. **Calls to action.** What does each role do to each object? Note the frequency, and whether it can
   be undone.
4. **Attributes.** What people need to know about it. Put them in **one ranking**, from the most to
   the least important. No ties: the ranking is what makes the next step easy.

### From the result to Mateu

| You found | It becomes | In Mateu |
|---|---|---|
| An **object** people look for | A listing and a record page, and a menu entry if they start from it | [`AutoCrud` or `Listing`](/ux-patterns/filters-and-listing/), a [route](/concepts/routes-and-mounts/), `@Menu` |
| An object that only exists inside another | No page of its own: part of its parent's | A `List<Row>` field or `@Subresource` |
| A **relationship** to many | A tab of the record with a listing in it | [`@Subresource`](/java-ui-definition/annotations/layout/#sub-resources-listings-in-tabs-subresource) |
| A relationship to a few, read with the record | A nested list in the same tab | A [`List<Row>` field](/java-ui-definition/grids/) |
| A relationship to one | A link to its page | `@LinkTo` on the field, or an action that returns its address |
| A **call to action** on the record | A button in the header: one primary, one or two more | `@Toolbar` |
| … that is rare | An entry under "More" | `@Toolbar(group = "More")` |
| … on one row | An action in the row | [`ColumnActionGroup`](/ux-patterns/filters-and-listing/) |
| … on several rows | An action in the bulk bar | [`@ListToolbarButton`](/ux-patterns/bulk-actions/) |
| … that is hard to undo | The same place, with a question | `confirm`, or `confirmationRequired` in a listing |
| **Attributes** 1 and 2 | Title and subtitle | `TitleSupplier`, `SubtitleSupplier` |
| The state | A badge in the header | A field of type `Status`, or `@BadgeInHeader` |
| The next three to five | Key figures in the header, four at most on Redwood | `@KPI`, and `ToneSupplier` for the one that needs attention |
| The first five to seven | Default columns of its listing | The row's fields, in that order |
| The rest that is used | Fields in a tab or a section | `@Tab`, `@Section` |
| What only the system needs | Nowhere | `@Hidden` |

## 2. UX

With the content settled, choose the pattern and check how it behaves:

1. **Pattern.** [Choosing a page template](/ux-patterns/choosing-a-page-template/) goes from the task
   to the template. Do not invent one: people already know the usual ones.
2. **Behaviour.** The [UX rules](/ux-patterns/ux-rules/) have a group for each part: lists, records,
   forms, wizards, messages, empty states and so on. Take the groups that apply.
3. **Walk it.** Do the most frequent task with only the goal in mind, and count the steps. Then make a
   mistake on purpose.

Mateu does much of this by default, so spend the time on what it cannot know: words, order, and what
happens when something goes wrong.

## 3. Graphic design

The design system of the [renderer](/design-systems/) already chose the colours, the type and the
spacing. What is left is to use them well. Take a screenshot with realistic data and go down this list;
each line is a [rule](/ux-patterns/ux-rules/#graphic-design) with its source.

- [ ] **Blur it.** The title, the key figures and the main action still stand out, and nothing less
  important does. `GD-01`
- [ ] **Few text sizes**, about three, and labels quieter than their values. `GD-02` `GD-14`
- [ ] **Equal gaps** for equal things, and one left edge. `GD-03` `GD-04`
- [ ] **Figures** to the right, with digits of the same width, and with their unit. `GD-05` `GD-06`
- [ ] **Colour** only where it means something, and never alone. `GD-07` `GD-08`
- [ ] **Badges** only for the exception, and no coloured bars on the edges. `GD-15` `GD-16`
- [ ] **Density** for someone who is here all day. `GD-09`
- [ ] **Few borders**, and no box inside a box. `GD-10`
- [ ] **Icons** from one set. `GD-11`
- [ ] **Light and dark**, both looked at. `GD-12`
- [ ] **Empty space** that looks intended. `GD-13`

If something fails, look first for the cause in the content: too many figures in the header or six
buttons of the same weight are not fixed with spacing.

## Example: the page of a booking

A travel agency that does not exist. The page of a booking is open all day in its office.

### Who and how often

| Role | Comes to | How often |
|---|---|---|
| Booking agent | See what is booked and what is still to be confirmed | Many times a day |
| Booking agent | Complete the passengers' details | Several times a day |
| Booking agent, accounts | Take a payment, or see what is left to pay | Several times a day |
| Accounts | Find an invoice | Weekly |
| Booking agent | See what was sent to the customer | Weekly |
| Manager | Find out who changed something | Rarely |

In one sentence: **see whether the trip is ready, and finish what is missing.**

### The ORCA table

| Object | Relationships | Calls to action | Attributes, most important first |
|---|---|---|---|
| **Booking** | belongs to one customer; has a few services, passengers, payments, invoices and messages, and many changes | take a payment, send the documents · *rare:* duplicate, cancel | code, lead passenger and destination, state, departure, travellers, total, left to pay |
| **Service** | belongs to a booking; has one supplier | add, change, remove | what it is, supplier, from, to, price, state |
| **Passenger** | belongs to a booking | add, complete the details | name, date of birth, travel document |
| **Payment** | belongs to a booking | take, refund | date, method, amount |
| **Invoice** | belongs to a booking and a customer | download, send | number, date, amount |
| **Message** | belongs to a booking | read, send again | date, to, subject |
| **Change** | belongs to a booking | none | date, who, what |
| **Customer** | has many bookings | open | *has its own page* |

### What it decides

- **Title and subtitle:** the code, then the lead passenger and the destination. People ask for a
  booking by either. `REC-01`
- **Header:** the state and four figures: departure, travellers, total and left to pay. `IA-03`
- **Actions:** *Take payment* is the primary one and *Send documents* sits beside it. *Open customer*,
  *Duplicate* and *Cancel booking* go under *More*, and cancelling asks first. `SCR-03` `IA-10`
- **Tabs, by frequency:** services, passengers, payments, invoices, communications, history.
  `IA-04`
- **What needs attention:** the first two tabs show how many they hold. A passenger with no travel
  document puts a ⚠ on the tab and a warning above it, so nobody has to open the tab to find out, and
  what is left to pay is red. `IA-11`

### In Mateu

The page is a class. Everything in the header is a field or a small method, and each tab is a
`@Subresource`; they appear in the order they are declared.

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Status` annotation and the `Status` record, for one), so wildcard imports
of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

```java
@PageWidth(PageWidthStyle.FULL_WIDTH)
public class BookingPage
    implements PostHydrationHandler, TitleSupplier, SubtitleSupplier, BannerSupplier, ToneSupplier {

  @Hidden String locator;                       // from the route
  @Hidden String summary;
  @Hidden int missingDocuments;

  Status status;                                // a Status field is the badge of the header

  @KPI LocalDate departure;                     // the header's key figures
  @KPI int travellers;
  @KPI Amount total;
  @KPI @Label("Left to pay") Amount leftToPay;

  // the tabs, by how often they are used; EAGER puts the number of rows on the tab
  @Subresource(load = Subresource.Load.EAGER) Services services;
  @Subresource(load = Subresource.Load.EAGER) Passengers passengers;
  @Subresource Payments payments;
  @Subresource Invoices invoices;
  @Subresource Communications communications;
  @Subresource History history;

  @Override
  public void onHydrated(HttpRequest httpRequest) {
    var booking = BookingStore.find(locator);
    summary = booking.leadPassenger() + " · " + booking.destination();
    status = new Status(StatusType.SUCCESS, "Confirmed");
    departure = booking.departure();
    travellers = booking.travellers();
    total = booking.total();                    // new Amount("EUR", 1552)
    leftToPay = booking.leftToPay();
    missingDocuments = booking.missingDocuments();
  }

  @Override
  public String title() {
    return "Booking " + locator;
  }

  @Override
  public String subtitle() {
    return summary;
  }

  @Override
  public List<PageBanner> banners() {
    return missingDocuments == 0
        ? List.of()
        : List.of(new PageBanner(BannerTheme.WARNING, "Travel documents missing",
            "Passengers with no travel document: " + missingDocuments));
  }

  @Override
  public StatusType toneOf(String name) {       // asked for each figure and each tab
    return switch (name) {
      case "leftToPay" -> leftToPay.value() > 0 ? StatusType.DANGER : null;
      case "Passengers" -> missingDocuments > 0 ? StatusType.WARNING : null;
      default -> null;
    };
  }

  @Toolbar(buttonStyle = ButtonStyle.primary, order = 1)
  Object takePayment() {
    return new Message("Payment taken");        // your own logic
  }

  @Toolbar(order = 2)
  Object sendDocuments() {
    return new Message("Documents sent");
  }

  @Toolbar(group = "More", order = 3)
  Object openCustomer() {
    return URI.create("/customers/C-207");
  }

  @Toolbar(group = "More", order = 4)
  Object duplicate() {
    return new Message("Booking duplicated");
  }

  @Toolbar(group = "More", order = 5,
      confirm = "Cancel booking ${state.locator}? The suppliers will be told.")
  Object cancelBooking() {
    return new Message("Booking cancelled");
  }
}
```

Give each figure its own type and leave the format to Mateu: a date and an amount are written in the
language of the interface, in the header as in the lists. The question before *Cancel booking* offers
*Go back* rather than a second "Cancel", because the action is itself called that.

Each tab is a crud that receives the booking's `locator`, because it has a field with that name. The
order of the row's fields is the order of the columns, so it is the ranking from the table:

```java
@Title("Services")
public class Services extends AutoCrud<Service> {

  @Hidden String locator;

  @Override
  public CrudStore<Service> store() {
    return new ServiceStore(locator);           // the services of this booking
  }
}

public record Service(
    @Hidden String id,
    String service,
    String supplier,
    LocalDate from,
    LocalDate to,
    Amount price,                               // with its currency
    Status status) implements Identifiable {}
```

Two routes tie the list and the record together. The code comes from the address, so every booking,
and every tab of it, has a link of its own:

```yaml
# specs/ui/routes.yaml
type: Routes
routes:
  - route: bookings
    viewModel: com.example.Bookings
  - route: bookings/:locator
    viewModel: com.example.BookingPage
```

```java
@Title("Bookings")
@RowRoute("bookings/${row.id}")
public class Bookings implements Listing<BookingRow> {

  @Override
  public ListingData<BookingRow> search(SearchRequest request, HttpRequest httpRequest) {
    return BookingStore.search(request);
  }
}
```

A tab that only shows, such as the history, can be a plain `Listing` instead of a crud. A list keeps its
own buttons inside a tab (*New*, *Delete*, a `@ListToolbarButton`), and what they open,
a new record or one of its rows, opens inside the tab.

![The header of the booking page: title, subtitle, a Confirmed badge, four key figures with what is left to pay in red, Take payment, Send documents and More; below, a warning about travel documents and six tabs, the first two with a count and the second with a warning sign](/images/docs/designing-a-screen/booking-header.png)

### In YAML

The same page as data. A figure here is a text, so its values come already written. Each `actionId` is an action the page or the
[action catalogue](/concepts/action-catalogue/) declares, or a method of the page's view model.

```yaml
type: Form
title: Booking ${route.locator}
subtitle: ${state.leadPassenger} · ${state.destination}
badges:
  - {label: "${state.status}", color: success}
kpis:
  - {label: Departure, value: "${state.departure}"}
  - {label: Travellers, value: "${state.travellers}"}
  - {label: Total, value: "${state.total}"}
  - {label: Left to pay, value: "${state.leftToPay}"}
toolbar:
  - {type: Button, label: Take payment, actionId: takePayment, buttonStyle: primary}
  - {type: Button, label: Send documents, actionId: sendDocuments}
  - type: ButtonGroup
    label: More
    buttons:
      - {type: Button, label: Open customer, actionable: {type: RouteLink, route: "customers/${state.customerId}"}}
      - {type: Button, label: Duplicate, actionId: duplicate}
      - type: Button
        label: Cancel booking
        actionId: cancelBooking
        confirm: Cancel booking ${route.locator}? The suppliers will be told.
content:
  - type: TabLayout
    tabs:
      - type: Tab
        label: Services
        routeKey: services
        content:
          type: Listing
          rowsSource: {url: "/api/bookings/${route.locator}/services"}
          columns:
            - {type: GridColumn, id: service, label: Service}
            - {type: GridColumn, id: supplier, label: Supplier}
            - {type: GridColumn, id: from, label: From, dataType: date}
            - {type: GridColumn, id: price, label: Price (€), dataType: money}
      - type: Tab
        label: Passengers
        routeKey: passengers
        content:
          type: Listing
          rowsSource: {url: "/api/bookings/${route.locator}/passengers"}
          columns:
            - {type: GridColumn, id: name, label: Name}
            - {type: GridColumn, id: document, label: Travel document}
      # payments, invoices, communications and history, the same way
```

On the .NET server the same page uses `[Kpi]`, `[Toolbar]` and `[Subresource]`; on the Python one,
`@kpi`, `@toolbar` and `Subresource`. There a key figure is a method that returns the value. The
[language Rosetta](/reference/language-rosetta/) has the rest.

### Look at it

Now the third layer, on the running page:

- **Blurred**, *Take payment* and the warning are the first things left, then the title and the figures.
  That is the right order while something is missing. `GD-01` ✅
- **Colour** marks what can be pressed, the state, the warning and the money owed, and nothing else.
  Each of them also says it in words. `GD-07` `GD-08` ✅
- **Amounts** have their currency, and read the same in the header and in the table, where they are
  aligned to the right. `GD-05` `GD-06` ✅
- **In dark**, the warning keeps its tint and stays the first thing seen. `GD-12` ✅
- **On a phone**, the figures and the buttons wrap instead of leaving the screen. `A11Y-10` ✅
- **With real data**, try a lead passenger with a very long name, a booking with twenty services and one
  with none. `SCR-14`
- **On Redwood**, the same classes give Redwood's own page: the warning runs across the top, the figures
  sit in a line under the title, and *Send documents* goes into the `⋯` menu. The amount owed is not
  red there; the figures of a Redwood header have no colour.

## Related

- [UX rules](/ux-patterns/ux-rules/) — the rules cited here, with their sources and how each is checked.
- [Choosing a page template](/ux-patterns/choosing-a-page-template/) — from the task to the template.
- [Item overview](/ux-patterns/item-overview/) — the other shape for a record: the key data stays beside the tabs.
- [How Mateu's UX is evaluated](/ux-patterns/how-ux-is-evaluated/) — how a finished screen is reviewed.
