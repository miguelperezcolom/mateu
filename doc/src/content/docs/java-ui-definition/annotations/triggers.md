---
title: "Trigger Annotations"
description: "Annotations for defining reactive triggers that fire on UI events."
---

Triggers let a component react to lifecycle events — page load, field value changes, completed actions, custom browser events, and more — by automatically invoking a named action without the user clicking a button.

---

## @Trigger

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

Declares a single reactive trigger. Repeatable via the `@Triggers` container, so multiple triggers can be stacked on the same class or method.

```java
@Repeatable(Triggers.class)
@Retention(RetentionPolicy.RUNTIME)
public @interface Trigger {
    TriggerType type();
    String actionId();
    int timeoutMillis() default 0;
    int times() default 1;
    String condition() default "";
    String calledActionId() default "";
    String propertyName() default "";
    String eventName() default "";
}
```

### Attributes

| Attribute | Type | Default | Description |
|---|---|---|---|
| `type` | `TriggerType` | — | The event that fires this trigger (required). |
| `actionId` | `String` | — | ID of the action to execute when the trigger fires (required). |
| `timeoutMillis` | `int` | `0` | Delay in milliseconds before the action is invoked. |
| `times` | `int` | `1` | How many times the trigger may fire. `0` means unlimited. |
| `condition` | `String` | `""` | Expression that must evaluate to `true` for the trigger to fire. |
| `calledActionId` | `String` | `""` | For `OnSuccess` / `OnError` — the preceding action whose completion fires this trigger. |
| `propertyName` | `String` | `""` | For `OnValueChange` — the field name to watch. |
| `eventName` | `String` | `""` | For `OnCustomEvent` — the name of the browser custom event to listen for. |

---

## TriggerType

| Value | When it fires |
|---|---|
| `OnLoad` | Once when the component is first rendered. |
| `OnSuccess` | After the action identified by `calledActionId` completes successfully. |
| `OnError` | After the action identified by `calledActionId` fails. |
| `OnValueChange` | When the value of the field named `propertyName` changes. |
| `OnCustomEvent` | When a browser custom event named `eventName` is dispatched. |

---

## @Triggers

Container annotation that holds multiple `@Trigger` declarations on the same element. You do not normally need to write `@Triggers` by hand — the Java compiler generates it automatically when you stack two or more `@Trigger` annotations.

```java
@Retention(RetentionPolicy.RUNTIME)
public @interface Triggers {
    Trigger[] value();
}
```

---

## When to use triggers vs. plain action methods

| Situation | Use |
|---|---|
| The user clicks a button to invoke logic | An action method (`@Button`, `@Toolbar`, `@Action`, etc.) |
| Logic must run as soon as the page loads | `@Trigger(type = TriggerType.OnLoad, actionId = "...")` |
| One field update must reload another field's options | `@Trigger(type = TriggerType.OnValueChange, ...)` |
| An action must chain automatically after another succeeds | `@Trigger(type = TriggerType.OnSuccess, calledActionId = "...")` |
| A third-party widget fires a custom browser event | `@Trigger(type = TriggerType.OnCustomEvent, eventName = "...")` |

Triggers are declared on the **class** (not on the action method itself), which keeps reactive wiring at the top of the file and keeps action methods focused on logic.

The method a trigger names is an ordinary action: **public**, or marked `@Action` when it is not. A
package-private method with no marker is not an action — the server refuses it — so the trigger
would do nothing.

`times` counts over the life of the component on screen: an `OnLoad` action that returns `this`
re-renders the view without firing itself again (with `times = 1`, the default); `times = 0` keeps
firing on every render, which is the polling idiom below. An action that fails (it throws, so the
answer carries an error message) runs its `OnError` triggers and **not** its `OnSuccess` ones.
An action with [step-up](/java-user-manual/advanced/step-up/) runs neither when the user closes the question:
it did not run, and nothing failed. When every attempt is refused it failed, so `OnError` runs.
A streamed action (`sse`, a `LongTask`) is judged once, at its end: any error message in it, or a task that ends
failed, runs `OnError` and not `OnSuccess`; a task the user cancels runs neither.
If the connection drops while the task is still running, the triggers
[don't wait for its real end](/reference/known-issues/#what-follows-a-long-task-doesnt-wait-for-its-end-if-the-connection-drops):
don't chain anything that can't be undone after a long task.

---

## Examples

### Auto-search on load

The listing fires the built-in `search` action as soon as it renders, so the table is populated without the user pressing a search button.

```java
// Changes.java
@Title("Changes")
@Service
@Scope("prototype")
@Trigger(type = TriggerType.OnLoad, actionId = "search")
public class Changes implements Listing<ChangeRow>, Searchable {

    @Override
    public ListingData<ChangeRow> search(SearchRequest request, HttpRequest httpRequest) {
        // ...
    }
}
```

### React to a field value change

```java
@Trigger(
    type = TriggerType.OnValueChange,
    propertyName = "country",
    actionId = "reloadRegions"
)
public class AddressForm {
    String country;
    String region;

    public Object reloadRegions() {
        // reload region options based on the current value of `country`
        return this;
    }
}
```

### Chain after a successful action

```java
@Trigger(
    type = TriggerType.OnSuccess,
    calledActionId = "save",
    actionId = "sendConfirmation"
)
public class OrderForm {

    @Toolbar
    @Action(validationRequired = true)
    void save() { /* persist */ }

    public void sendConfirmation() { /* send email */ }
}
```

### Multiple triggers on one class

Stack `@Trigger` annotations directly — the `@Triggers` container is implicit.

```java
@Trigger(type = TriggerType.OnLoad, actionId = "loadDefaults")
@Trigger(type = TriggerType.OnValueChange, propertyName = "planType", actionId = "recalcPrice")
public class PricingForm {
    String planType;
    double price;

    public void loadDefaults() { planType = "standard"; }
    public Object recalcPrice() { price = pricingService.calc(planType); return this; }
}
```

### Delayed polling with a timeout

```java
@Trigger(type = TriggerType.OnLoad, actionId = "pollStatus", timeoutMillis = 3000, times = 0)
public class JobStatusPage {
    String status;

    public Object pollStatus() {
        status = jobService.getStatus(jobId);
        return this;
    }
}
```

`times = 0` means the trigger fires indefinitely every `timeoutMillis` milliseconds until the user navigates away.

**See it live in the Explorer:** [Dependent fields](https://explorer.mateu.io/behaviour/forms/dependent-fields)
