---
title: "Metadata supplier interfaces"
---

These lightweight interfaces let you provide page metadata (title, subtitle, browser title, banners, badges) dynamically at runtime instead of hardcoding them with annotations.

---

# BannerSupplier

Provides page banners dynamically. Banners appear below the page header and above the first form section, rendered as highlighted message cards.

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

`BannerSupplier` takes precedence over `@Banner`-annotated methods when both are present.

```java
public interface BannerSupplier {
    List<PageBanner> banners();
}
```

## Usage

```java
@UI("/dashboard")
public class DashboardPage implements BannerSupplier {

    @Override
    public List<PageBanner> banners() {
        List<PageBanner> result = new ArrayList<>();
        if (maintenanceScheduled) {
            result.add(new PageBanner(BannerTheme.WARNING,
                "Scheduled maintenance",
                "The system will be unavailable Sunday 02:00–04:00 UTC."));
        }
        if (degradedMode) {
            result.add(new PageBanner(BannerTheme.DANGER,
                "Degraded mode",
                "Some features may not respond.",
                true,  // closeable
                0));   // no auto-dismiss
        }
        return result;
    }
}
```

`PageBanner` convenience constructor: `new PageBanner(BannerTheme, String title, String description)` — `closeable` defaults to `false` and `timeoutSeconds` to `0`.

---

# HeaderBadgesSupplier

Provides page-header status chips dynamically — the code twin of `@BadgeInHeader`. Badges appear in the page header strip alongside the title — useful for status flags that depend on data loaded at render time.

`HeaderBadgesSupplier` takes precedence over `@BadgeInHeader`-annotated fields when both are present.

```java
public interface HeaderBadgesSupplier {
    List<Badge> headerBadges();
}
```


## Usage

```java
@UI("/booking/:id")
public class BookingDetailPage implements HeaderBadgesSupplier {

    String status;

    @Override
    public List<Badge> headerBadges() {
        return switch (status) {
            case "CONFIRMED" -> List.of(Badge.builder()
                .text("Confirmed").color(BadgeColor.success.name())
                .pill(true).build());
            case "CANCELLED" -> List.of(Badge.builder()
                .text("Cancelled").color(BadgeColor.error.name())
                .pill(true).build());
            default -> List.of();
        };
    }
}
```

`Badge` is a fluent builder record — see the [Badge component reference](/java-ui-definition/components/badge/) for all options.

---

# TitleSupplier

Provides the page title dynamically.

```java
public interface TitleSupplier {
    String title();
}
```

## Usage

```java
public class CustomerDetailPage implements ComponentTreeSupplier, TitleSupplier {

    private final CustomerRepository repo;

    @Override
    public Component component(HttpRequest httpRequest) {
        var id = httpRequest.lastPathItem();
        return Form.builder().title(title()).build();
    }

    @Override
    public String title() {
        return "Customer detail";
    }
}
```

```yaml
# src/main/resources/specs/ui/routes.yaml
type: Routes
routes:
  - route: customers/:id
    viewModel: com.example.CustomerDetailPage
```

---

# SubtitleSupplier

Provides the page subtitle dynamically.

```java
public interface SubtitleSupplier {
    String subtitle();
}
```

## Usage

```java
public class ReportPage implements ComponentTreeSupplier, SubtitleSupplier {

    @Override
    public Component component(HttpRequest httpRequest) {
        return Form.builder().title("Report").subtitle(subtitle()).build();
    }

    @Override
    public String subtitle() {
        return "Generated on " + LocalDate.now();
    }
}
```

```yaml
# src/main/resources/specs/ui/routes.yaml
type: Routes
routes:
  - route: report
    viewModel: com.example.ReportPage
```

---

# ToneSupplier

Colours a key figure or marks a tab from the data: an amount still due in red, a warning on the tab
with something to check.

```java
public interface ToneSupplier {
    StatusType toneOf(String name);
}
```

It is asked once for each `@KPI` (with the name of its field or method) and once for each tab (with
its `key`, then with its label). Answer `INFO`, `SUCCESS`, `WARNING` or `DANGER`; `null` or `NONE`
leave it as it is.

## Usage

```java
public class BookingRecord implements ToneSupplier {

    @KPI String pending;
    boolean overdue;
    int unconfirmed;

    @Subresource(tab = "Services", load = Subresource.Load.EAGER)
    Services services;

    @Override
    public StatusType toneOf(String name) {
        return switch (name) {
            case "pending" -> overdue ? StatusType.DANGER : null;
            case "Services" -> unconfirmed > 0 ? StatusType.WARNING : null;
            default -> null;
        };
    }
}
```

| | What it looks like |
|---|---|
| Key figure | its value in the tone's colour (on Redwood the header has no room for a colour) |
| Tab in `WARNING` or `DANGER` | a ⚠ before its count, or alone when it has no count |
| Tab in `INFO` or `SUCCESS` | its count in the tone's colour, where the design system can colour it; nothing without a count |

Colour alone does not say what is wrong: keep the reason in the text, a badge or a notice.

The other backends: .NET `IToneSupplier.ToneOf`, Python `ToneSupplier.tone_of`, TypeScript
`toneOf(name)`. In a fluent page, set `tone` on the `KPI` or the `Tab`.

---

# DetailContentSupplier

Replaces the content of a record's read-only detail page — a CRUD's `/{id}` page, an editable view in
view mode — with the component it returns. Implemented by the view class (for an `AutoCrud<T>`, `T`).

```java
public interface DetailContentSupplier {
    Component detailContent(HttpRequest httpRequest);
}
```

The page header and toolbar are kept, and the editor and creation form are not affected. A
`ComponentTreeSupplier` (such as an `ItemOverview`) is expanded in place, so its buttons reach the
page's handlers. `null` keeps the default read-only form. See
[The record page](/java-user-manual/build/customizing-crud-and-listings/#the-record-page) for an example.

---

# ValidationSupplier

Provides cross-field validations programmatically — an alternative to the `@Validation` annotation for dynamic validation logic.

```java
public interface ValidationSupplier {
    List<Validation> validations();
}
```

## Usage

```java
public class BookingForm implements ValidationSupplier {
    LocalDate startDate;
    LocalDate endDate;

    @Override
    public List<Validation> validations() {
        return List.of(
            new Validation("state.startDate > state.endDate", "endDate", "End date must be after start date")
        );
    }
}
```

---

# RuleSupplier

Provides conditional UI rules programmatically — an alternative to the `@Rule` annotation.

```java
public interface RuleSupplier {
    List<Rule> rules();
}
```

## Usage

```java
public class AccountForm implements RuleSupplier {
    String accountType;
    String vatNumber;

    @Override
    public List<Rule> rules() {
        return List.of(
            Rule.builder()
                .filter("state.accountType != 'BUSINESS'")
                .action(RuleAction.SetAttributeValue)
                .fieldName("vatNumber")
                .fieldAttribute(RuleFieldAttribute.hidden)
                .value(true)
                .build()
        );
    }
}
```

---

# DataSupplier

Provides arbitrary data to the component on each render cycle.

```java
public interface DataSupplier {
    Object data(HttpRequest httpRequest);
}
```

## Usage

```java
public class SummaryPage implements ComponentTreeSupplier, DataSupplier {

    @Override
    public Component component(HttpRequest httpRequest) {
        return Form.builder().title("Summary").build();
    }

    @Override
    public Object data(HttpRequest httpRequest) {
        return Map.of("totalRevenue", revenueService.getTotal());
    }
}
```

```yaml
# src/main/resources/specs/ui/routes.yaml
type: Routes
routes:
  - route: summary
    viewModel: com.example.SummaryPage
```

---

# CommandSupplier

Provides a list of `UICommand` objects that the client executes after rendering.

```java
public interface CommandSupplier {
    List<UICommand> commands(HttpRequest httpRequest);
}
```

## Usage

```java
public class SetupPage implements ComponentTreeSupplier, CommandSupplier {

    @Override
    public Component component(HttpRequest httpRequest) {
        return new Text("Setting up...");
    }

    @Override
    public List<UICommand> commands(HttpRequest httpRequest) {
        return List.of(UICommand.navigateTo("/dashboard"));
    }
}
```

```yaml
# src/main/resources/specs/ui/routes.yaml
type: Routes
routes:
  - route: setup
    viewModel: com.example.SetupPage
```

---

# PostHydrationHandler

Called by Mateu after it re-hydrates the component state from the client. Use it to perform side effects or load data after the state has been populated.

```java
public interface PostHydrationHandler {
    void onHydrated(HttpRequest httpRequest);
}
```

## Usage

```java
public class OrderForm implements PostHydrationHandler {
    String orderId;
    String status;

    @Override
    public void onHydrated(HttpRequest httpRequest) {
        // called after orderId/status have been populated from the client state
        auditService.log("Order form loaded: " + orderId);
    }
}
```

---

# FooterSupplier

Supplies the components drawn in a page's **footer** region, below its content. It is the
programmatic counterpart of `@Footer` fields (each `@Footer`-annotated component field of the page
goes there); when a page implements `FooterSupplier`, its `footer()` is used and the `@Footer`
fields are ignored.

```java
public interface FooterSupplier {
    Collection<Component> footer();
}
```

## Usage

```java
@UI("/orders/:id")
public class OrderPage implements FooterSupplier {
    String status = "Open";

    @Override
    public Collection<Component> footer() {
        return List.of(new Text("Prices include VAT. Last synchronised with the ERP an hour ago."));
    }
}
```
