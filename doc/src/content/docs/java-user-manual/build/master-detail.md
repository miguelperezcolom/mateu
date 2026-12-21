---
title: "Master-detail (Process + Steps)"
---

A master-detail UI in Mateu is built by embedding a child CRUD orchestrator inside a parent screen, not by using `List<Entity>`.

:::tip[One record, several views of it?]
When the "detail" is not a list of children but several parts of the same record shown one at a time
(a booking's guest, folios, notes…), use [`MasterDetailView`](/java-user-manual/build/master-detail-view/).
:::

The pattern applies to any parent-child relationship: Order + OrderLines, Customer + Contacts, Project + Tasks. This page uses a Process + Steps example to show the mechanics clearly. The [golden example](/java-user-manual/build/orders-customers-order-lines/) applies the same pattern to Orders and OrderLines with a full backend stack.

---

## Goal

We want:

- a Process (parent)
- a list of Steps (children)
- full CRUD on Steps inside the Process screen

---

## Process (parent)

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

```java
@Style(StyleConstants.CONTAINER)
public class ProcessPage {

    String id;

    String name;

    Callable<?> steps = () -> MateuBeanProvider
        .getBean(Steps.class)
        .withProcessId(id);

}
```

```yaml
# src/main/resources/specs/ui/routes.yaml
type: Routes
routes:
  - route: processes/:id
    viewModel: com.example.ProcessPage
```

### Key idea

- `steps` is NOT `List<ProcessStep>`
- it is a dynamic UI block
- resolved after the viewmodel is hydrated

How the `Callable` is embedded: Mateu calls it and embeds **the crud it returns** as an island of
its own — the crud's class decides its route (its `@UI`, or a `routes.yaml` entry; a crud with
neither must be a [`@Subresource`](/java-ui-definition/annotations/data/#subresource)), and the simple
fields of the returned instance (`processId` here, including those it inherits from a base class)
are the island's starting state. So `withProcessId(id)` is what scopes the listing, and the same
crud can also be a menu entry of its own, listing every process's steps. The typed alternative is a
field `@Subresource(context = "processId=id") Steps steps;`.

A list embedded this way is one piece of the record's page: the breadcrumb and the previous/next
buttons stay with the record, the list asks for the page size it declares and is as tall as its rows
(up to the window, then it scrolls), with a pager only when there is more than one page. It has no
search bar when there is nothing to search or filter: override `searchable()` to answer `false`, and
extend `FilteredAutoCrud<NoFilters, Row>` instead of `AutoCrud<Row>` so its fields are not offered as filters.

---

## Steps (child CRUD)

```java
public class Steps extends AutoCrud<ProcessStep> {
    @Override
    public CrudStore<ProcessStep> store() {
        return new StepStore(); // your CrudStore<ProcessStep>; its save assigns a new step's id
    }

    String processId;

    public Steps withProcessId(String processId) {
        this.processId = processId;
        return this;
    }

}
```

---

## ProcessStep model

```java
record ProcessStep(
    String id,
    String processId,
    String name
) implements Identifiable {}
```

`id` is technical: the store assigns it when it saves a new step (see
[Who assigns the id](/java-user-manual/build/entity-interfaces/#who-assigns-the-id)).

---

## What Mateu generates

Inside the Process screen:

- list of steps (scoped by `processId`)
- readonly detail view per step

If you need create/edit/delete on the child, extend `AutoCrud` instead.

---

## Why this approach

This is preferred over:

```java
List<ProcessStep> steps;
```

Because:

- `List<ProcessStep>` becomes a simple editable structure
- it does NOT provide full CRUD behavior
- it couples UI to domain structure

---

## Mental model

```mermaid
flowchart TD
    P["ProcessPage\nid · name · Callable&lt;?&gt; steps"]
    P -->|resolves after hydration| S["Steps\nextends AutoCrud&lt;ProcessStep&gt;\nscoped by processId"]
    S --> CR["Read-only on ProcessStep\nlist · view"]
```

- parent → state + composition
- child → independent CRUD
- composition → `Callable<?>`

---

## When to use

Use this pattern when:

- child entities have their own lifecycle
- you need CRUD inside another screen
- you want explicit control over data boundaries

---

## Summary

- do NOT model child collections as `List<Entity>`
- use embedded orchestrators instead
- compose using `Callable<?>`

This is the Mateu way to build master-detail UIs.

---

## Next

- [Relationships vs embedded CRUDs](/java-user-manual/build/relationships-vs-embedded-cruds/) — when to use `@Lookup`, `List<Entity>`, or an embedded orchestrator
- [Golden example: Orders, Customers and Order lines](/java-user-manual/build/orders-customers-order-lines/) — the same pattern applied with a full adapter and repository stack

**See it live in the Explorer:** [Row selection driving a self-reloading island](https://explorer.mateu.io/behaviour/communication/master-detail)
