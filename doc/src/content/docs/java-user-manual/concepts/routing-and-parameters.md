---
title: "Routing and parameters"
---

Mateu binds URL parameters directly to ViewModel fields. There are no controllers, no manual parsing, and no mapping layer.

The URL is just another input to your UI state.

---

## Path parameters

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

Define placeholders in the route (its [`routes.yaml` entry](/concepts/routes-and-mounts/)) using `:name` syntax. Mateu maps them to fields with matching names.

```java
public class ProductForm {

    String id;   // receives the value from the URL

}
```

```yaml
# src/main/resources/specs/ui/routes.yaml
type: Routes
routes:
  - route: products/:id
    viewModel: com.example.ProductForm
```

Navigating to `/products/abc-123` sets `id = "abc-123"` before any action runs.

A page that belongs to no app can declare the parameter in its own `@UI`: `@UI("/products/:id")` answers
`/products/abc-123` (and any deep link under it) with `id = "abc-123"`. A literal path next to it, such as
`@UI("/products/new")`, wins. A value that is not a plain path segment (a quote, an encoded slash) answers 404.

---

## Query parameters

Fields not covered by path parameters are populated from the query string automatically.

```java
public class ProductForm {

    String id;       // from path
    int version;     // from query string

}
```

Navigating to `/products/abc-123?version=2` sets:

- `id = "abc-123"`
- `version = 2`

Mateu handles type conversion. A missing parameter uses the field's default Java value.

---

## Full example

```java
public class ProductForm {

    String id;
    int version;

    @NotBlank
    String name;

    @Stereotype(FieldStereotype.radio)
    ProductStatus status;

    @ReadOnly
    String audit;

    @Button
    void inspect() {
        audit = "id=" + id + ", version=" + version + ", name=" + name;
    }

}
```

URL:

```
http://localhost:8080/products/abc-123?version=2
```

Result before the user acts:

- `id = "abc-123"`
- `version = 2`
- `name` and `status` are populated from whatever the browser sent as form state

---

## What this enables

Traditional architectures require:

1. Controller receives request
2. Controller parses parameters
3. Controller maps to a DTO
4. DTO is passed to the UI layer

With Mateu:

1. URL maps directly to the ViewModel

No intermediate layer. No boilerplate.

---

## Notes

- Routes can also be declared as data in a `routes.yaml` route registry, which is merged over the annotation-derived routes (authored entries win). See the [route registry](/concepts/routes-and-mounts/).
- Field names must match parameter names exactly (case-sensitive)
- Type conversion is automatic for primitives and common types (`String`, `int`, `long`, `boolean`, `LocalDate`, etc.)
- Missing parameters leave fields at their Java default value

---

## Next

- [UI vs Route](/java-user-manual/concepts/ui-vs-route/)
- [State, actions and fields](/java-user-manual/concepts/state-actions-and-fields/)
- [Action behavior](/java-user-manual/concepts/action-behavior/)

**See it live in the Explorer:** [Route parameters & precedence](https://explorer.mateu.io/behaviour/navigation/route-params)
