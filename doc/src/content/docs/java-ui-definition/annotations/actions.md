---
title: "Action Annotations"
description: "Annotations for defining actions, buttons, and toolbar operations."
---

These annotations add interactive buttons and actions to pages, forms, and listings. They control where buttons appear, how they behave before executing (validation, confirmation), and what happens after they run.

---

## @Action

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

Attaches a configurable action to a method. Repeatable via the `@Actions` container, so multiple `@Action` entries can stack on the same method.

```java
@Repeatable(Actions.class)
@Retention(RetentionPolicy.RUNTIME)
public @interface Action {
    String id() default "";
    boolean background() default false;
    boolean validationRequired() default false;
    boolean confirmationRequired() default false;
    boolean rowsSelectedRequired() default false;
    String confirmationTitle() default "";
    String confirmationMessage() default "";
    String confirmationText() default "";
    String confirmationDenialText() default "";
    String modalTitle() default "";
    String customEventName() default "";
    String customEventDetail() default "";
    String href() default "";
    String js() default "";
    boolean sse() default false;
    String fieldsToValidate() default "";
    boolean bubble() default false;
    String shortcut() default "";
    int timeoutMillis() default 0;
    boolean idempotent() default false;
    String busyLabel() default "";
}
```

### Attributes

| Attribute | Type | Default | Description |
|---|---|---|---|
| `id` | `String` | `""` | Action ID. Auto-inferred from the method name when empty. |
| `background` | `boolean` | `false` | Run the action without blocking the UI. |
| `validationRequired` | `boolean` | `false` | Validate the form before executing. |
| `confirmationRequired` | `boolean` | `false` | Show a confirmation dialog before executing. |
| `rowsSelectedRequired` | `boolean` | `false` | Require at least one row selected in a listing. |
| `confirmationTitle` | `String` | `""` | Title shown in the confirmation dialog. |
| `confirmationMessage` | `String` | `""` | Body text of the confirmation dialog. |
| `confirmationText` | `String` | `""` | Label for the confirm button. |
| `confirmationDenialText` | `String` | `""` | Label for the button that declines. Blank: "Cancel", or "Go back" when the question itself speaks of cancelling. |
| `modalTitle` | `String` | `""` | Title of the confirmation dialog when `confirmationTitle` is empty. |
| `customEventName` | `String` | `""` | Browser custom event to fire on completion. |
| `customEventDetail` | `String` | `""` | Payload attached to the custom event. |
| `href` | `String` | `""` | Navigate to this URL instead of calling a method. |
| `js` | `String` | `""` | Execute JavaScript on the client side. |
| `sse` | `boolean` | `false` | Stream results to the UI via Server-Sent Events. |
| `fieldsToValidate` | `String` | `""` | Comma-separated field IDs to validate (subset validation). |
| `bubble` | `boolean` | `false` | Bubble the action result to the parent component. |
| `shortcut` | `String` | `""` | Keyboard shortcut that runs the action (see [Keyboard shortcuts](#keyboard-shortcuts)). |
| `timeoutMillis` | `int` | `0` | Client-side ceiling for the request; past it the user is told the server took too long. `0` keeps the client default. |
| `idempotent` | `boolean` | `false` | Safe to re-send: the client may retry it by itself on a transient failure (reads are retried anyway). |
| `busyLabel` | `String` | `""` | What the pressed button says beside its spinner while the action runs (`"Saving…"`). Blank keeps the button's own label. Translated like any label; announced once to screen readers; no effect on a `background` action. See [the busy button](/ux-patterns/slow-connections/#the-busy-button). |

### Example

```java
public class OrderForm {
    String orderId;

    @Action(
        validationRequired = true,
        confirmationRequired = true,
        confirmationTitle = "Delete order",
        confirmationMessage = "This cannot be undone. Continue?",
        confirmationText = "Delete",
        confirmationDenialText = "Cancel"
    )
    void delete() {
        orderRepository.delete(orderId);
    }
}
```

`@Action` is most useful when combined with `@Toolbar` to place the button in a specific location on the screen.

A slow action can say what it is doing while it runs — the button shows a spinner and the busy
label, keeps its width, and the rest of the screen stays usable:

```java
@Toolbar
@Action(validationRequired = true, busyLabel = "Saving…")
Message save() {
    orderRepository.save(this);
    return Message.success("Saved");
}
```

---

### Actions referenced by components

A component can name an action itself: a `PlanningBoard`'s `moveActionId`, a `MetricCard`'s, a `Button`'s or an `EntityHeader` `Fact`'s `actionId`, a `Calendar`'s `dayActionId`, and so on. The web client only sends an action to the server when the screen **advertises** it. Any other action bubbles up unclaimed and is lost.

The screen advertises every action id in its component tree that it has an **action method** for: a public method with that name, or a non-public one marked `@Action` (the same rule the server applies before running it — in strict action mode, the default, an unmarked public method runs only for an id its view advertises like this). So `@Action` is only needed for its options (confirmation, `sse`, a shortcut…) or on a non-public method:

```java
public class RoomDiary implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest httpRequest) {
    return PlanningBoard.builder()
        // …
        .moveActionId("moveStay")   // advertised: the method below handles it
        .openActionId("openStay")   // not advertised: no method here
        .build();
  }

  public Object moveStay(HttpRequest httpRequest) { … }
}
```

An id the screen has no method for is left alone, because it may belong to an enclosing component. The same rule holds on the .NET and Python backends.

A `Button` that carries its own handler — `new Button("Increment", () -> new State(increment()))`, or a `Runnable` — needs no method at all: the server runs the handler of the button the action id names, so the screen always advertises the ids of those buttons, wherever they sit in the tree (a layout, a `Card`, a form's header or footer). A nested `ComponentTreeSupplier` advertises and runs its own.

The one exception is an id of the [action catalogue](/concepts/action-catalogue/): a named, client-runnable flow or REST call declared once in `specs/ui/actions.yaml`. When the screen neither declares the id nor has a method for it, the catalogue's entry travels with the screen and runs in the browser. The screen's own method always wins.

## @Button

Marks a field or method as a button rendered at the bottom of the form body.

```java
@Target({ElementType.FIELD, ElementType.METHOD})
@Retention(RetentionPolicy.RUNTIME)
public @interface Button {
    ButtonStyle buttonStyle() default ButtonStyle.none;
    ButtonColor buttonColor() default ButtonColor.none;
    ButtonSize buttonSize() default ButtonSize.none;
    String group() default "";
    boolean separatorBefore() default false;
    int order() default 0;
}
```

The button label is derived from the method or field name (unless overridden with `@Label`).

### Attributes

| Attribute | Type | Default | Description |
|---|---|---|---|
| `buttonStyle` | `ButtonStyle` | `none` | Visual style (`primary`, `secondary`, `tertiary`, `tertiaryInline`). |
| `buttonColor` | `ButtonColor` | `none` | Color theme (`success`, `error`, `warning`, `contrast`, `normal`). |
| `buttonSize` | `ButtonSize` | `none` | Size (`small`, `normal`, `large`). |
| `group` | `String` | `""` | Group name. Methods sharing the same group are merged into a single dropdown button. The group label is derived from the group name. |
| `separatorBefore` | `boolean` | `false` | Renders a visual separator before this button (or group). |
| `order` | `int` | `0` | Explicit position in the button bar. Lower values appear first. Use this to guarantee ordering because Java reflection does not preserve declaration order. |

### Example

```java
@UI("")
@Title("Simple Form")
public class SimpleForm {

    @NotEmpty
    String name;

    @Button
    public Message greet() {
        return new Message("Hello " + name + "!");
    }
}
```

### Button groups

Methods sharing the same `group` value are collapsed into a single dropdown button:

```java
@Button(group = "exports", order = 10)
void exportCsv() { ... }

@Button(group = "exports", order = 11)
void exportExcel() { ... }

@Button(group = "exports", order = 12)
void exportPdf() { ... }
```

### Separators

```java
@Button(order = 1)
void save() { ... }

@Button(order = 2, separatorBefore = true)
void delete() { ... }
```

Unlike `@Toolbar`, `@Button` places the button at the bottom of the form rather than in the toolbar strip at the top.

![Simple form with a @Button — Greet action at the bottom](/images/docs/first-app/result.png)

---

## @ListToolbarButton

Marks a method as a toolbar button in a listing view. The method receives the list of currently selected rows. `rowsSelectedRequired` defaults to `true`, so the button stays disabled until the user selects at least one row; set `confirmationRequired = true` to ask for confirmation before destructive operations. A confirmation text in its `@Action` makes it ask too.

```java
@Target({ElementType.METHOD})
@Retention(RetentionPolicy.RUNTIME)
public @interface ListToolbarButton {
    boolean confirmationRequired() default false;
    boolean rowsSelectedRequired() default true;
}
```

### Attributes

| Attribute | Type | Default | Description |
|---|---|---|---|
| `confirmationRequired` | `boolean` | `false` | Show a confirmation dialog before executing. |
| `rowsSelectedRequired` | `boolean` | `true` | Disable the button until at least one row is selected. |

### Example

```java
// Products.java
@UI("/products")
@Slf4j
public class Products extends AutoCrud<Product> {
    @Override
    public CrudStore<Product> store() {
        return new ProductStore(); // your CrudStore<Product>
    }

    @ListToolbarButton
    void doSomethingOnRows(List<Product> selection) {
        log.info("do something on {}", selection);
    }
}
```

To let the button run without a selection, set `rowsSelectedRequired` to `false`:

```java
@ListToolbarButton(rowsSelectedRequired = false)
public Object refresh(List<Grupo> selection) {
    return Message.builder().text("Refreshed " + selection.size() + " items").build();
}
```

### Look and confirmation texts

`@ListToolbarButton` only says WHICH toolbar the button belongs to — a crud has two, this one and the detail view's. How it looks and how it behaves are declared by [`@Toolbar`](#toolbar) and [`@Action`](#action) on the same method, exactly as on a detail-view method:

```java
@ListToolbarButton
@Toolbar(buttonStyle = ButtonStyle.secondary, buttonColor = ButtonColor.error, order = 10)
@Action(confirmationTitle = "Cancel processes",
        confirmationMessage = "Cancelling stops every selected process. This cannot be undone.",
        confirmationText = "Cancel them",
        confirmationDenialText = "Keep running")
@Label("Cancel")
public Message cancel(List<Process> selection) { ... }
```

The button asks because its question is written. `confirmationRequired = true` alone asks with a standard question. The flags of both annotations are merged by OR, so adding an `@Action` for its texts never turns off the selection guard; `@Action.id()` is ignored (the dispatch id is `action-on-row-<method>`). See [Bulk actions](/ux-patterns/bulk-actions/#making-it-look-and-read-dangerous).

A busy label goes there too: `@Toolbar(busyLabel = "Confirming…")` on the same method.

---

## @ViewToolbarButton

Marks a method as a toolbar button on a detail or editor screen.

```java
@Target({ElementType.METHOD})
@Retention(RetentionPolicy.RUNTIME)
public @interface ViewToolbarButton {
    boolean confirmationRequired() default false;
}
```

Like `@ListToolbarButton`, it takes its look from an `@Toolbar` and its behaviour (confirmation texts included) from an `@Action` on the same method. The button runs at once. It asks first when you write `confirmationRequired = true`, or a confirmation text in its `@Action`: keep that for what destroys something or cannot be undone.

On a CRUD record's view, the method may take the record shown (and the CRUD, and the `HttpRequest`). When it answers only with a `Message` (or a list of them), the view shows the record again, reloaded from the store, so a button that changes the record ("Return loan") needs no `UICommand.navigateTo(...)` to refresh it. Any other answer (a navigation, an overlay…) is used as it is.

### Attributes

| Attribute | Type | Default | Description |
|---|---|---|---|
| `confirmationRequired` | `boolean` | `false` | Show a confirmation dialog before executing. |

### Example

```java
public class OrderDetailPage {
    String orderId;

    @ViewToolbarButton
    void printOrder() {
        pdfService.print(orderId);
    }

    @ViewToolbarButton(confirmationRequired = true)
    void cancelOrder() {
        orderService.cancel(orderId);
    }
}
```

---

## @Toolbar

Places a method or field in the toolbar area of the current view. Combine with `@Action` to add fine-grained behaviour (validation, confirmation, etc.).

```java
@Target({ElementType.FIELD, ElementType.METHOD})
@Retention(RetentionPolicy.RUNTIME)
public @interface Toolbar {
    ButtonStyle buttonStyle() default ButtonStyle.none;
    ButtonColor buttonColor() default ButtonColor.none;
    ButtonSize buttonSize() default ButtonSize.none;
    String group() default "";
    boolean separatorBefore() default false;
    int order() default 0;
}
```

### Attributes

| Attribute | Type | Default | Description |
|---|---|---|---|
| `buttonStyle` | `ButtonStyle` | `none` | Visual style (`primary`, `secondary`, `tertiary`, `tertiaryInline`). |
| `buttonColor` | `ButtonColor` | `none` | Color theme (`success`, `error`, `warning`, `contrast`, `normal`). |
| `buttonSize` | `ButtonSize` | `none` | Size (`small`, `normal`, `large`). |
| `group` | `String` | `""` | Group name. Methods sharing the same group are merged into a single dropdown button. The group label is derived from the group name. |
| `separatorBefore` | `boolean` | `false` | Renders a visual separator before this button (or group). |
| `order` | `int` | `0` | Explicit position in the toolbar. Lower values appear first. Use this to guarantee ordering because Java reflection does not preserve declaration order. |

### Example

```java
// CreateReleaseForm.java
@Toolbar
@Action(validationRequired = true)
Object create() {
    var businessKey = UUID.randomUUID().toString();
    return URI.create("/workflow/processes/" + businessKey + "?returnTo=/controlPlane/releases");
}
```

### Button groups

Methods sharing the same `group` value are collapsed into a single dropdown button in the toolbar:

```java
@Toolbar(group = "exports", order = 10)
void exportCsv() { ... }

@Toolbar(group = "exports", order = 11)
void exportExcel() { ... }
```

### Separators

```java
@Toolbar(order = 1)
void save() { ... }

@Toolbar(order = 2, separatorBefore = true)
void dangerousAction() { ... }
```

`@Toolbar` can also be placed on a field when the field holds a pre-built component that should appear in the toolbar.

---

## Keyboard shortcuts

Any action annotated with `@Action(shortcut = "...")` is triggered automatically when the user presses the configured key combination. No button click is required.

```java
@Toolbar
@Action(shortcut = "ctrl+s")
Object save() { ... }

@Button
@Action(shortcut = "ctrl+t", validationRequired = true)
Object test() { ... }
```

### Shortcut format

Shortcuts are expressed as a `+`-separated string. Modifier keys (`ctrl`, `alt`, `shift`, `meta`) can appear in any order before the main key. The main key is the last segment and is matched against the browser's `KeyboardEvent.key` value (case-insensitive) **or** its `KeyboardEvent.code` (`KeyS`, `Digit1`, `Numpad1`…), so a modifier+letter or modifier+digit shortcut works whatever the keyboard layout (on layouts where Ctrl+Alt or AltGr remaps `key` to a symbol) and on the numeric keypad. On a Mac, `ctrl+s` answers to
⌘S as well as to Control+S, so one shortcut serves everybody.

| Example | Triggers on |
|---|---|
| `"ctrl+s"` | Ctrl + S |
| `"ctrl+shift+z"` | Ctrl + Shift + Z |
| `"alt+f4"` | Alt + F4 |
| `"enter"` | Enter (no modifier) |
| `"meta+s"` | Cmd + S (macOS) |

### Shortcuts in subforms

Shortcuts also work on buttons inside nested types (subforms). Mateu propagates the shortcut through the `ButtonDto` and the parent component picks it up by scanning the component tree.

![Action features — toolbar button, keyboard shortcut and confirm dialog](/images/docs/annotations/action-features.png)

```java
public record ShippingDetails(String address, String city) {

    @Button
    @Action(shortcut = "ctrl+t")
    Object confirm() { ... }
}
```

### Running an action on Enter

Use `shortcut = "enter"` — it goes through the same keyboard listener as any other shortcut.

---

## @AutoSave

**Target:** `TYPE`

Automatically triggers a save action whenever the user changes a field value, without requiring them to click a button. The action is debounced: the framework waits until the user has stopped making changes for at least `debounceMillis` milliseconds before dispatching the call.

```java
@Retention(RetentionPolicy.RUNTIME)
@Target({ElementType.TYPE})
public @interface AutoSave {
    int debounceMillis() default 800;
    String action() default "save";
}
```

### Attributes

| Attribute | Type | Default | Description |
|---|---|---|---|
| `debounceMillis` | `int` | `800` | Milliseconds to wait after the last field change before calling the action. Resets on each new change. |
| `action` | `String` | `"save"` | ID of the action method to invoke. Matches the method name (or `@Action(id = ...)` if set). |

### Example

```java
@UI("/settings")
@AutoSave                          // debounceMillis=800, action="save" by default
public class SettingsForm {

    String displayName;
    String email;

    @Toolbar
    public Message save() {
        settingsService.update(displayName, email);
        return new Message("Saved");
    }
}
```

With a longer debounce and a custom action name:

```java
@AutoSave(debounceMillis = 1500, action = "persist")
public class DraftEditor {

    @Stereotype(FieldStereotype.richText)
    String content;

    @Toolbar
    public void persist() {
        draftService.save(content);
    }
}
```

### When two people have it open

The save sends **every field of the form**, as it stands on that screen: a tab opened an hour ago puts
back what somebody changed since. Where that can happen, keep the revision the screen was loaded with
and refuse a save that comes from an older one:

```java
@AutoSave
public class TaskForm {
    @Hidden("true") String id;
    @Hidden("true") int revision;      // what the record was at when this screen read it
    String title;

    Object save() {
        if (revision != tasks.revisionOf(id)) {
            throw new IllegalStateException("Somebody changed this task. Reload to see it.");
        }
        revision = tasks.save(id, title);   // the store adds one
        return new State(this);
    }
}
```

An editable listing does this by itself when its record has a `@Version`
field.

### How debounce works

Every time the user edits a field, a timer starts counting down `debounceMillis` ms. If the user edits another field before the timer expires, it resets. The action fires only once the user has been idle for the full debounce window.

| `debounceMillis` | Typical use |
|---|---|
| 500–800 ms | Settings screens, short fields |
| 1000–1500 ms | Rich text editors, longer inputs |
| 2000+ ms | High-latency backends or expensive saves |

---

## @WizardCompletionAction

Marks the final action in a multi-step wizard flow. When the annotated method is invoked, Mateu collects the state from all wizard steps before calling it.

```java
@Retention(RetentionPolicy.RUNTIME)
@Target({ElementType.FIELD, ElementType.METHOD, ElementType.ANNOTATION_TYPE})
public @interface WizardCompletionAction {
  @Experimental("early wizard completion (since 3.0)")
  String availableFromStep() default "";
}
```

| Attribute | Default | Description |
|---|---|---|
| `availableFromStep` | `""` | **Experimental.** The step (its field name) from which the completion action is already offered beside "Next", so a user with nothing more to add can finish early. Empty = only on the last step before the result. |

### Example

```java
public class SetupWizard extends Wizard {
    StepOne stepOne;
    StepTwo stepTwo;
    StepThree stepThree;

    @WizardCompletionAction
    Object finish() {
        setupService.apply(stepOne, stepTwo, stepThree);
        return URI.create("/dashboard");
    }
}
```

The framework calls the `@WizardCompletionAction` method only after all steps have been filled in. It is the last visible button rendered in the wizard navigation.

---

## @Banner

**Target:** `METHOD`

Marks a method as a page banner — a highlighted message block rendered below the page header and above the first form section. Banners are built once alongside the component metadata and appear on every render.

```java
@Retention(RetentionPolicy.RUNTIME)
@Target(ElementType.METHOD)
public @interface Banner {
    BannerTheme theme() default BannerTheme.INFO;
    String title() default "";
    boolean closeable() default false;
    int timeoutSeconds() default 0;
}
```

### Attributes

| Attribute | Type | Default | Description |
|---|---|---|---|
| `theme` | `BannerTheme` | `INFO` | Visual theme of the banner |
| `title` | `String` | `""` | Banner heading. Falls back to the method name if empty. |
| `closeable` | `boolean` | `false` | Shows a dismiss button so the user can hide the banner |
| `timeoutSeconds` | `int` | `0` | Auto-dismisses the banner after N seconds (0 = never) |

### `BannerTheme` values

| Value | Appearance |
|---|---|
| `INFO` | Blue — informational |
| `SUCCESS` | Green — positive outcome |
| `WARNING` | Amber — caution |
| `DANGER` | Red — error or critical message |
| `NONE` | Default / unstyled |

### Declarative banner (method returns `String`)

The annotated method may return `String` to supply a dynamic description; returning `null` or blank hides the banner.

```java
@UI("/maintenance")
public class MaintenancePage {

    @Banner(theme = BannerTheme.WARNING, title = "Maintenance window")
    String maintenanceNotice() {
        return scheduled ? "Scheduled maintenance on Sunday 02:00–04:00 UTC." : null;
    }

    boolean scheduled = true;
}
```

### Fixed banner (void method)

If the method returns `void`, the banner is always shown with the `title` text.

```java
@Banner(theme = BannerTheme.INFO, title = "Read-only mode", closeable = true)
void readOnlyBanner() {}
```

### Programmatic: `BannerSupplier`

Implement `BannerSupplier` when banner logic is too complex for a single annotation or you need multiple banners. It takes precedence over `@Banner` methods.

```java
@UI("/orders")
public class OrdersPage implements BannerSupplier {

    @Override
    public List<PageBanner> banners() {
        if (serviceDown) {
            return List.of(
                new PageBanner(BannerTheme.DANGER, "Service unavailable",
                    "Order processing is currently offline.")
            );
        }
        return List.of();
    }
}
```

`PageBanner` constructor:

```java nocheck
// Full constructor
new PageBanner(BannerTheme theme, String title, String description,
               boolean closeable, int timeoutSeconds)

// Convenience constructor (closeable=false, timeoutSeconds=0)
new PageBanner(BannerTheme theme, String title, String description)
```

### Action-returned banners

Action methods (e.g. `@Toolbar`, `@Button`) can return `PageBanner`, `List<PageBanner>`, or `PageBanners` to show banners dynamically after an action completes.

```java
@Toolbar
Object validate() {
    if (hasErrors()) {
        return new PageBanner(BannerTheme.DANGER, "Validation failed", errorSummary());
    }
    return new PageBanner(BannerTheme.SUCCESS, "All checks passed", "Ready to submit.");
}
```

**Replace vs append**: by default, returning a `PageBanner` or `List<PageBanner>` replaces any banners previously shown by actions. Use `PageBanners` to control this explicitly:

```java
// Replace existing action banners
return PageBanners.replace(new PageBanner(BannerTheme.INFO, "Step 1 complete", ""));

// Accumulate banners across multiple action calls
return PageBanners.append(new PageBanner(BannerTheme.WARNING, "Warning", details));
```

Action banners are cleared when the page is rendered again — navigating to another page, or an action returning `this` — except the banners that arrive in that same answer (`List.of(this, PageBanners.append(...))` keeps them).

![Banners — INFO and WARNING messages below the page header](/images/docs/components/banners.png)

---

## @Fab

**Target:** `METHOD`

Marks a method as a Floating Action Button (FAB) — a round button fixed to the bottom-right of the screen.

```java
@Retention(RetentionPolicy.RUNTIME)
@Target(ElementType.METHOD)
public @interface Fab {
    String icon() default "vaadin:plus";
    String label() default "";
    ButtonStyle buttonStyle() default ButtonStyle.primary;
    int order() default 0;
}
```

### Attributes

| Attribute | Type | Default | Description |
|---|---|---|---|
| `icon` | `String` | `"vaadin:plus"` | Vaadin icon name displayed inside the button |
| `label` | `String` | `""` | Tooltip / aria-label for the button |
| `buttonStyle` | `ButtonStyle` | `primary` | Visual style (same values as `@Button`) |
| `order` | `int` | `0` | Stack order when multiple FABs are present (lower = closer to the edge) |

### App-level FABs

A `@Fab` on a method of an `@UI`-annotated app class creates a **global** FAB visible on every page, stacked above the AI assistant FAB at `right: 1.5rem`.

```java
@UI("/app")
@App(AppVariant.HAMBURGER_MENU)
public class MyApp {

    @Fab(icon = "vaadin:plus", label = "New order", order = 0)
    Object newOrder() {
        return new CreateOrderForm();
    }
}
```

![FAB — floating action buttons in the bottom-right corner](/images/docs/annotations/fab.png)

### Page-level FABs

A `@Fab` on a method of a page class creates a **page-scoped** FAB visible only while that page is active, stacked at `right: 5.5rem` (to avoid overlapping global FABs).

```java
@UI("/customers")
public class CustomerListPage {

    @Fab(icon = "vaadin:plus", label = "Add customer")
    Object addCustomer() {
        return new CreateCustomerForm();
    }
}
```

---

## @FieldAction

:::caution[Experimental]
Field actions are new in 3.1 and may still change.
:::

Puts buttons **on a field**: each one runs a method of the class that declares the field, like any other action. That method can answer a message, commands, a drawer or the view itself. It is repeatable and works on any field.

```java
@FieldAction(method = "review", label = "Review", icon = "vaadin:eye")
@FieldAction(method = "cleanUp")           // label: "Clean up"
String description;

public Object review(FieldActionEvent event) {
  return Message.success("Reviewing " + event.value());
}

public void cleanUp() {
  description = "";
}
```

### Attributes

| Attribute | Default | Description |
|-----------|---------|-------------|
| `method` | — | Name of the method to run, on the class declaring the field |
| `label` | the method's name, humanized | The button's text |
| `icon` | none | The button's icon |

### What the method is told

The method may take the `HttpRequest` and/or a `FieldActionEvent`. The event carries:

- `fieldId()`: the field the button was pressed on.
- `value()`: the value the field held **in the browser**, typed or not yet sent.
- `language()`: the language on screen. It is null except on a multilingual field.
- `origin()`: where the action came from ([below](#where-an-action-came-from)).

Naming a method in `@FieldAction` declares it as an action, so it needs no other marker. It must be public, or take the event.

The value and the origin are **client data**: never base an access decision on them. The server still checks that the caller may see the field, and runs only a method that a field of the view declares. Any other `fieldaction-` id is refused.

### On the wire, and in the other backends

A field carries its buttons in `fieldActions` (`actionId` = `fieldaction-<field>-<method>`, `label`, `icon`), and the view advertises those ids. Every renderer draws them after the control: Vaadin (Lumo and Aura), Redwood, Primer, UI5, SLDS, the phone app and the desktop app.

The .NET and Python backends write the same:

```csharp
[FieldAction(nameof(Review), Label = "Review", Icon = "vaadin:eye")]
public string Description { get; set; } = "";

public object Review(FieldActionEvent e) => …;
```

```python
description: Annotated[str, FieldAction("review", label="Review", icon="vaadin:eye")] = ""

def review(self, event: FieldActionEvent): ...
```

## Where an action came from

:::caution[Experimental]
`actionOrigin()` is experimental (since 3.0): its shape may still change.
:::

Every action request carries its **origin**, as the client tells it:

- **how** it was set off (`ActionTrigger`):
  - `click`: a click or tap on a control;
  - `shortcut`: a keyboard shortcut;
  - `trigger`: OnLoad, OnValueChange, AutoSave or a poll;
  - `event`: a `@SubscribeTo` subscription;
  - `agent`: an AI agent operating the screen;
  - `system`: a server command;
  - `unknown`: the client said nothing.
- **which control** fired it (`controlId`): its id, or else the action id it carries.
- **which field** it belongs to (`fieldId`), for a field's own actions.

Read it from the request:

```java
@Action
Object save(HttpRequest httpRequest) {
    var origin = httpRequest.actionOrigin();
    if (origin.trigger() == ActionTrigger.shortcut) {
        log.info("saved with the keyboard");
    }
    // two buttons sharing one action: tell them apart by the control
    var fromHeader = "header-save".equals(origin.controlId());
    ...
}
```

It is **client data**: use it to log, measure or tell two buttons apart, **never** to decide what the
caller may do. A caller can send any origin. Older clients send none, and `actionOrigin()` then answers
`ActionOrigin.UNKNOWN`. The ports read the same request member: .NET `RunActionRqDto.Origin`
(`Trigger`, `ControlId`, `FieldId`) and Python `request.origin` (`trigger`, `control_id`, `field_id`; `None` when the client said nothing).

## Action method return values

Action methods can return different types to drive the UI after execution:

| Return type | Effect |
|---|---|
| `void` / `null` | Nothing happens; the current view stays open. |
| A Java object or record (a form, a listing, etc.) | Mateu navigates to that object as a new view. |
| `URI` | The browser navigates to the given URL. |
| `Message` | A toast notification is shown (`Message.builder().text("...").build()`). |
| `PageBanner` / `List<PageBanner>` | Shows banners on the current page (replaces existing). |
| `PageBanners` | Shows banners with explicit replace/append semantics. |
| `UICommand` / `List<UICommand>` | Runs the commands: navigate, push a URL, mark dirty/clean, announce, download, run another action… |
| `Collection` mixing the above | Each element applies: `List.of(this, Message.success("Saved"))` re-renders the page **and** shows the toast; `this` with `PageBanners.append(...)` keeps the banners that came with it. |
| `Dialog` / `Drawer` / `ConfirmDialog` | Opens the overlay over the page. A returned `ConfirmDialog` runs the action of the button the user picks, on the view that returned it. |

```java
// Navigate to a URL
Object create() {
    return URI.create("/workflow/processes/" + UUID.randomUUID());
}

// Open another component
CreateReleaseForm createRelease(List<ChangeRow> selectedRows, HttpRequest httpRequest) {
    return createReleaseForm.withUser(extractUser(httpRequest));
}

// Show a toast
@ListToolbarButton(confirmationRequired = false)
public Object refresh(List<Grupo> selection) {
    return Message.builder().text("Refreshed " + selection.size() + " items").build();
}

// Show a banner dynamically
@Toolbar
Object check() {
    return new PageBanner(BannerTheme.SUCCESS, "Check passed", "System is healthy.");
}
```

**See it live in the Explorer:** [@Toolbar, @Button and @Action](https://explorer.mateu.io/behaviour/actions/action-annotations) · [Confirmations](https://explorer.mateu.io/behaviour/actions/confirmations) · [Floating action buttons](https://explorer.mateu.io/behaviour/actions/fabs) · [Banners from actions](https://explorer.mateu.io/behaviour/actions/action-banners)
