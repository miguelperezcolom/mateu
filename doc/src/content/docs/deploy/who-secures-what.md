---
title: What Mateu secures and what your application secures
description: Never base your security on what happens in the UI. Your backend decides, in each use case. Mateu's roles choose what is shown.
---

**Never base your application's security on what happens in the UI.** In Mateu you choose which menu entries, fields and
buttons are shown. Your backend decides, in each use case, what each person may do and what information they get.

Mateu is the UI. It helps with security, and your application is responsible for it. That holds for reading as much as
for writing, and whatever calls the use case: a button in Mateu, your REST API, a job or a test.

| | Who does it |
|---|---|
| Asking for a sign-in, and checking the token | **Your application**, with your framework's security. [One recipe per framework](/deploy/sign-in/#ask-for-a-sign-in) |
| Deciding what each person may do | **Your application**, in each use case |
| Deciding what information each person gets: which records, and which data of each one | **Your application**, in each use case |
| Choosing which menu entries, pages, fields and buttons each person is shown | **You, in Mateu**, with a role on the page, the field or the action |
| Refusing the calls that those roles don't allow | **Mateu** too, as one more barrier. Never the only one |
| Showing the sign-in, sending the token, renewing it | **Mateu** |

## Check the permission in the use case

Use your framework's security, as in any other application. With Spring Security:

```java title="OrderUseCases.java"
@Service
public class OrderUseCases {

  private final OrderRepository orders;

  public OrderUseCases(OrderRepository orders) {
    this.orders = orders;
  }

  // Reading: which orders, and which data of each one
  @PreAuthorize("isAuthenticated()")
  public Optional<OrderView> find(String id) {
    var caller = SecurityContextHolder.getContext().getAuthentication();
    var manager = isManager(caller);
    return orders.findById(id)
        .filter(order -> manager || order.salesperson().equals(caller.getName()))
        .map(order -> new OrderView(order.id(), order.customer(), manager ? order.margin() : null));
  }

  // Writing: only a manager
  @PreAuthorize("hasRole('manager')")
  public void cancel(String id) {
    orders.cancel(id);
  }

  private static boolean isManager(Authentication caller) {
    return caller.getAuthorities().stream().anyMatch(a -> "ROLE_manager".equals(a.getAuthority()));
  }
}
```

- **Which records:** a salesperson gets their own orders. Anybody else's is answered as if it didn't exist.
- **Which data:** only a manager gets the margin. For the others the use case doesn't return it, so no screen, export or
  API can show it by mistake.
- **What they may do:** only a manager can cancel, from wherever the call comes.

`@PreAuthorize` does nothing until you add `@EnableMethodSecurity` to a configuration class. `hasRole` reads Spring
Security's authorities: if your roles come in a token, map them with a `JwtAuthenticationConverter`.

The page only calls the use case:

```java title="OrderPage.java"
@UI("/order")
@Component
@Scope("prototype")
public class OrderPage {

  private final OrderUseCases useCases;

  String id;

  public OrderPage(OrderUseCases useCases) {
    this.useCases = useCases;
  }

  @EyesOnly(roles = "manager") // who is shown the button
  @Button
  Message cancel() {
    try {
      useCases.cancel(id);     // who may cancel
    } catch (org.springframework.security.access.AccessDeniedException e) {
      throw new UserFacingException("Only a manager can cancel an order.");
    }
    return new Message("Order cancelled");
  }
}
```

Without the `catch`, the order isn't cancelled either, but the user reads "Something went wrong" and the log gets an
error.

## What a role in Mateu is for

A role on a page, a field or a button (`@EyesOnly`, `access:`) chooses what each person is shown, so that nobody finds
buttons that they can't use.

**A field hidden in the UI is presentation**, whether a role hides it or not. If somebody mustn't have the value, the use
case doesn't return it.

Mateu also does this with the roles you declare:

- It answers 403 to many of the requests of somebody without the role, such as opening the page or running the action.
- It leaves the value of a hidden field out of much of what it sends to the browser.

Both are one more barrier. Don't rely on them: a class without its role, or a value that also travels somewhere else, is
enough to get past them. [How it works](/java-user-manual/advanced/security/).

## Locks: read-only for some people

A lock (`ReadOnlyUnless`, `DisabledUnless`) on a field, or on the class of a plain page, shows it read-only to whoever
doesn't have the role. What the page shows, and what the server does with a value sent anyway, depend on where the role
is written, as the table shows.

What the server does is one more barrier. Your use case has to check what each person may change, and return only
what each person may see.

| Where the role is written | What the page shows | What the server does with a value sent for it |
|---|---|---|
| A lock on a field with a plain value | The field, read-only | Drops the value, with no error, and keeps its own |
| `EyesOnly` on a field with a plain value | Nothing: the field is hidden | Drops the value, with no error, and keeps its own |
| A lock on the class of a plain page | The page, read-only | Doesn't drop it everywhere |
| A lock on the class of a form or a list with its own save, or on the field that holds one | Usually the form or the list as if there were no lock | Doesn't check it everywhere |

A lock on a whole class, or on the field that holds a form or a list, isn't checked everywhere on the server. So your
use case has to refuse the change. If only a manager may change a customer, the use case that saves a customer says so.

In Java, that is the `@PreAuthorize` of [the example above](#check-the-permission-in-the-use-case):

```java title="CustomerUseCases.java"
@PreAuthorize("hasRole('manager')")
public void save(Customer customer) {
  customers.save(customer);
}
```

In C#, with ASP.NET Core's user:

```csharp
public class CustomerUseCases(IHttpContextAccessor http, CustomerStore customers)
{
    public void Save(Customer customer)
    {
        if (http.HttpContext?.User.IsInRole("manager") != true)
            throw new UserFacingException("Only a manager can change a customer.");
        customers.Save(customer);
    }
}
```

In Python and TypeScript, with the identity your authentication established, the one you hand Mateu:

```python
from mateu_ui.uidl import Identity, UserFacingException


def save_customer(customer: Customer, caller: Identity | None) -> None:
    if caller is None or "manager" not in caller.roles:
        raise UserFacingException("Only a manager can change a customer.")
    CUSTOMERS[customer.id] = customer
```

```ts
import { UserFacingException } from "@mateu-io/server";

export function saveCustomer(customer: Customer, caller: { roles?: string[] } | null): void {
  if (!caller?.roles?.includes("manager")) {
    throw new UserFacingException("Only a manager can change a customer.");
  }
  customers.set(customer.id, customer);
}
```

Where the lock is drawn, on a field or a plain page, keep it as well: it is what the user is shown.

## What your application does

- **Requires a sign-in.** Mateu does not: a UI with no rule in front of it is open to anybody. Add the
  [recipe](/deploy/sign-in/#ask-for-a-sign-in) and [check it](/deploy/sign-in/#check-your-application-in-a-minute).
- **Checks the permission in each use case**, and returns only the records and the data that the caller may have.
- **Puts a role on every class a request can open**: each page, each form and list shown inside a page (in a field,
  a tab or a dialog), each crud and its record class, and the button that opens a dialog. A role on a page's class
  protects only that class, not the forms and lists inside it; the same goes for the UI (or app) class. A role on a menu
  entry does not protect the page it opens. `access:` on the route of a page that contains a list protects the
  page, not the list: put the role on the list's class (and on its record class), or give the list a route of its own in the
  routes file, with its own `access:`.
  [Give permissions](/deploy/sign-in/#give-permissions).
- **Does not decide by the address**: a rule on the URL path does not say who may use a page or a UI.
- **Loads again what matters.** The method of an ordinary button receives the fields as the browser sent them. Before
  acting on something important, load it from your store.
- **Protects its own endpoints**, the ones that are not Mateu's.

## What else Mateu does

- **Keeps the server's value of what the user cannot edit**, for the calls the server makes for a page, the conditions
  of its buttons and the lists inside it, whatever the browser sends.
- **Runs only what the page offers**: an action or a type that the application does not expose is refused.
- **Refuses what other sites could send with your user's cookies**: its calls only accept JSON, and cross-origin access
  is off until you list the origins.

## What Mateu does not do

- It does not know what your business allows, or which records and data belong to whom.
- It does not decode or validate tokens. It reads the identity that your framework established. The one exception is
  a [`bff` provider](/deploy/sign-in-settings/#bff-mateus-server-is-the-oidc-client), where Mateu's server runs the
  sign-in; your framework still validates the access token.
- It does not hide a page because its path looks private.
