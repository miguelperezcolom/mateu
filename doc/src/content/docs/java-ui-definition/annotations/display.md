---
title: "Display Annotations"
description: "Annotations for visual display components: avatars, KPIs, widgets and details."
---

These annotations control how field values are presented visually — as tiles, collapsible panels, navigation entries, or custom widgets.

---

## @Avatar

**Target:** `FIELD`

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

No attributes. Renders the field as an avatar component — either an image (when the field holds a URL) or a styled initials badge (when the field holds a name string).

```java
@Target(ElementType.FIELD)
@Retention(RetentionPolicy.RUNTIME)
public @interface Avatar {}
```

### Example

```java
public class UserCard {
    @Avatar
    String profilePhotoUrl;

    String displayName;
}
```

---

## @KPI

**Target:** `FIELD`

No attributes. Shows the field in the page's header, as its label over its value, instead of in the form: the figures a record is judged by.

A figure is written by its type, in the language of the interface: a date (`LocalDate`, `LocalDateTime`), a time or an [`Amount`](/java-user-manual/concepts/fluent-components/fluent-display-components/#amount-monetary-value) reads as it does in a listing. Any other value is shown as its text, so give the field its own type instead of formatting it. In YAML a figure is always a text.

On Vaadin and Aura the header of a page with key figures stays in view: once it has scrolled away it is pinned as one line with the title, the key figures and the actions (not below 600 px). For the tiles of a dashboard use a `MetricCard`.

```java
@Target(ElementType.FIELD)
@Retention(RetentionPolicy.RUNTIME)
public @interface KPI {}
```

### Example

```java
public class DashboardPage {
    @KPI
    int totalInvoices = 142;

    @KPI
    Amount totalRevenue = new Amount("EUR", 48320);  // €48,320.00 in English, 48.320,00 € in German

    @KPI
    double averageOrderValue = 340.28;
}
```

To colour a figure from the data (an amount overdue in red), implement
[`ToneSupplier`](/java-ui-definition/interfaces/metadata-suppliers/#tonesupplier).

![KPI tiles on a dashboard page](/images/docs/components/kpi.png)

---

## @Widget

**Target:** `FIELD`

No attributes. Marks a field as a custom widget. The field's type must implement the appropriate widget interface. Mateu delegates rendering entirely to the widget.

```java
@Target(ElementType.FIELD)
@Retention(RetentionPolicy.RUNTIME)
public @interface Widget {}
```

### Example

```java
public class DashboardPage {
    @Widget
    Component salesChart;

    @Widget
    Component revenueKpi;
}
```

---

## @Details

**Target:** `FIELD`

Wraps the field content in a collapsible details/summary component. The `summary` attribute is the header shown in the collapsed state; set `opened` to `true` to start the panel expanded.

```java
@Target(ElementType.FIELD)
@Retention(RetentionPolicy.RUNTIME)
public @interface Details {
    String theme() default "";
    String style() default "";
    String summary() default "";
    boolean opened() default false;
}
```

### Attributes

| Attribute | Type | Default | Description |
|---|---|---|---|
| `summary` | `String` | `""` | Label shown in the collapsed header |
| `opened` | `boolean` | `false` | Whether the panel is initially expanded |
| `theme` | `String` | `""` | Visual theme variant |
| `style` | `String` | `""` | Inline CSS applied to the details container |

### Example

```java
public class OrderForm {
    String orderId;
    String status;

    @Details(summary = "Internal notes", opened = false)
    String internalNotes;
}
```

---

## @Menu

**Target:** `FIELD`

Renders the field as a navigation menu entry. The `description` attribute is a hint for AI assistants to understand the purpose of the menu item.

```java
@Target(ElementType.FIELD)
@Retention(RetentionPolicy.RUNTIME)
public @interface Menu {
    boolean selected() default false;
    String description() default "";
}
```

### Attributes

| Attribute | Type | Default | Description |
|---|---|---|---|
| `selected` | `boolean` | `false` | Whether this menu entry is shown as active/selected |
| `description` | `String` | `""` | Hint text for AI assistants describing the entry's purpose |

### Example

```java
public class SidebarPage {
    @Menu(selected = true, description = "Main overview dashboard")
    Component dashboard;

    @Menu(description = "Manage customer records")
    Component customers;
}
```

---

## @Button

**Target:** `FIELD`, `METHOD`

No attributes. Renders a method as a clickable button, or a field as a button action. When placed on a method, Mateu calls that method on click. See also the [actions](/java-ui-definition/actions/) reference.

```java
public @interface Button {}
```

### Example

```java
public class OrderForm {
    String orderId;

    @Button
    void save() {
        // called when the button is clicked
    }
}
```

---

## @Status

**Target:** `FIELD`

Renders an enum or String field as a coloured status badge in listings and detail views. Requires two mandatory attributes — `mappings` (enum value → badge colour) and `defaultStatus` (fallback colour for unmapped values).

```java
public @interface Status {
    StatusMapping[] mappings();
    StatusType defaultStatus();
}
```

```java
public @interface StatusMapping {
    String from();   // enum constant name or string value
    StatusType to(); // badge colour
}
```

### `StatusType` values

| Value | Colour |
|---|---|
| `SUCCESS` | Green |
| `WARNING` | Orange / yellow |
| `DANGER` | Red |
| `INFO` | Blue / informational |
| `NONE` | Default / neutral |

### Example

```java
public enum OrderStatus { PENDING, CONFIRMED, CANCELLED, NO_SHOW }

public class OrderRow {

    @Status(
        defaultStatus = StatusType.NONE,
        mappings = {
            @StatusMapping(from = "PENDING",   to = StatusType.WARNING),
            @StatusMapping(from = "CONFIRMED", to = StatusType.SUCCESS),
            @StatusMapping(from = "CANCELLED", to = StatusType.DANGER),
            @StatusMapping(from = "NO_SHOW",   to = StatusType.INFO)
        }
    )
    OrderStatus status;
}
```

> **Note:** Both `mappings` and `defaultStatus` are mandatory — `@Status` alone does not compile. The `from` string must match the enum constant name exactly (case-sensitive).

In a **read-only** form (a `@ReadOnly` field, a read-only page or a record's view), the field reads
as the same badge as the listing column, in the tone its mappings give the value, instead of plain
text. An editable `@Status` field stays the select (or text box) it is. On the wire the read-only
field is `dataType: "status"` with `tones` (value → success, warning, danger, info or neutral; every
enum constant, the unmapped ones in `defaultStatus`'s tone), and its value stays the raw constant
(conformance case `status-field`). .NET: `[Status]` + `[StatusMapping]`; Python: `Status({...},
default=...)`; TypeScript: `@status({...}, default)`.

![Status badges — green Available, red Out of stock](/images/docs/annotations/status.png)

---

## @PlainText

**Target:** `FIELD`, `METHOD`

No attributes. Renders the field's value as plain, read-only text instead of an input control — denser and unmistakably display-only. Typically combined with [`@ReadOnly`](/java-ui-definition/annotations/visibility/) on information-heavy screens. Booleans render as a check / dash icon.

It is opt-in and orthogonal: it does not change the default rendering of any field that is not annotated, so existing forms are unaffected.

```java
@Retention(RetentionPolicy.RUNTIME)
@Target({ElementType.FIELD, ElementType.METHOD})
public @interface PlainText {}
```

### Example

```java
public class CheckInForm {
    @ReadOnly @PlainText String hotel;
    @ReadOnly @PlainText LocalDate arrival;
    @ReadOnly @PlainText boolean guaranteed;   // shown as ✓ / —
}
```

Pairs well with [`@Compact`](/java-ui-definition/annotations/layout/#compact) and [`@Zones`](/java-ui-definition/annotations/layout/#zones--zone) for dense, single-screen layouts.

![PlainText — read-only field values without input chrome](/images/docs/annotations/plain-text.png)

---

## @Multiline

**Target:** `TYPE`, `FIELD`

Several lines of text. On an **editable** field it renders a text area (stereotype `textarea`, the same as `@Stereotype(FieldStereotype.textarea)`), so the line breaks the user types reach the server. On a `@PlainText` field it lets the read-only value wrap instead of truncating it with an ellipsis. On the class, it makes every plain-text field of the class wrap.

C# `[Multiline]` and Python `Multiline()` answer the same.

```java
@Retention(RetentionPolicy.RUNTIME)
@Target({ElementType.TYPE, ElementType.FIELD})
public @interface Multiline {}
```

### Example

```java
public class IncidentForm {
    @Multiline
    String description;   // a text area: Enter starts a new line

    @ReadOnly @PlainText @Multiline
    String notes;   // wraps across multiple lines instead of truncating
}
```

---

## @BadgeInHeader

**Target:** `FIELD`

Marks a field as a status chip rendered in the **page header strip** (not in the form body). The field is automatically excluded from the form layout.

- **Boolean field**: the badge is shown when the value is `true`; the text comes from `label` (falls back to the field's derived label if empty).
- **String field**: the field value is used as badge text; `null` or blank hides the badge.

For programmatic control implement `HeaderBadgesSupplier` (see [metadata suppliers](/java-ui-definition/interfaces/metadata-suppliers/)).

![BadgeInHeader — status chip in the page header strip](/images/docs/annotations/badge.png)

```java
@Retention(RetentionPolicy.RUNTIME)
@Target(ElementType.FIELD)
public @interface BadgeInHeader {
    String label() default "";
    String color() default "normal";
    boolean primary() default false;
    boolean small() default true;
    boolean pill() default true;
}
```

### Attributes

| Attribute | Type | Default | Description |
|---|---|---|---|
| `label` | `String` | `""` | Badge text override (boolean fields: text shown when `true`) |
| `color` | `String` | `"normal"` | Vaadin Lumo badge theme: `normal`, `success`, `error`, `warning`, `contrast` |
| `primary` | `boolean` | `false` | Uses the primary colour fill |
| `small` | `boolean` | `true` | Renders a smaller badge |
| `pill` | `boolean` | `true` | Rounds the badge into a pill shape |

### Example

```java
@UI("/checkin/:id")
public class CheckInForm {

    // Boolean: shown as "VIP" badge (success/green) when true
    @BadgeInHeader(label = "VIP", color = "success")
    boolean vip;

    // String: displays the value directly; hidden when null or blank
    @BadgeInHeader(color = "warning")
    String pendingWarning;  // e.g. "OVERBOOKING", "NO CREDIT CARD"

    // rest of form fields…
}
```

---

## Boolean badges — `FieldStereotype.badge`

Annotating a boolean with `@Stereotype(FieldStereotype.badge)` renders it as a coloured chip whose text is the field label — lit (green) when `true`, muted when `false`. Useful for flag rows where many on/off indicators must be scannable at a glance.

```java
@ReadOnly @Stereotype(FieldStereotype.badge) @Label("Guaranteed") boolean guaranteed;
@ReadOnly @Stereotype(FieldStereotype.badge) @Label("VIP")        boolean vip;
```

---

## @Stereotype vs @Representation

These two annotations are closely related but govern different rendering contexts:

| Annotation | Controls |
|---|---|
| `@Stereotype` | The **input widget** used in edit mode |
| `@Representation` | How the value is **displayed** in read-only / list view |

Both can be combined on the same field to independently control each context.

```java
// Edit mode: textarea input; read-only mode: rendered as Markdown
@Stereotype(FieldStereotype.textarea)
@Representation(FieldStereotype.markdown)
String description;
```

See [field-types](/java-ui-definition/annotations/field-types/) for the complete `FieldStereotype` enum reference.

**See it live in the Explorer:** [Plain-text rendering](https://explorer.mateu.io/behaviour/forms/plain-text) · [Separators & text sizes](https://explorer.mateu.io/behaviour/form-layout/separators-text-sizes)
