---
name: mateu-dotnet
description: Build Mateu UIs in C# on ASP.NET Core (Mateu.NET) — classes marked [UI] become forms, CRUDs, listings, wizards, dashboards and an app shell, served on the Mateu wire so any Mateu renderer draws them. Use when writing or fixing a C#/.NET Mateu app: Program.cs wiring, views, actions, Crud<T>, capability listings, [App]/[MenuItem] menus, security, tests. Triggers on [UI] attribute, Mateu.AspNetCore, Mateu.Uidl, AddMateu, MapMateu, Crud<T>, IListing, [MenuItem], MATEU_UI with .cs/.csproj files.
---

# Mateu in C# (.NET, ASP.NET Core)

Mateu.NET emits the **same wire** as the Java server (`POST /mateu/v3/sync/{route}` → a
`UIIncrement` JSON), so the stock renderers (Vaadin web, Redwood, React Native, IntelliJ) draw a
C# backend unchanged. You write plain classes; **never** write controllers, DTOs or frontend code
for the UI. Java (`@UI`) → skill `mateu`; YAML pages/routes → skill `mateu-yaml`; Python →
`mateu-python`; TypeScript → `mateu-typescript`; Rust → `mateu-rust`.

## Setup

```bash
dotnet new web -n MyApp && cd MyApp
dotnet add package Mateu.AspNetCore     # brings Mateu.Uidl, Mateu.Core, Mateu.Dtos
```

NuGet versions follow the Java release: `v3.0.0` → `3.0.0` (a pre-release such as `v3.1-rc.N` → `3.1.0-rc.N` needs `--prerelease`). Targets net10.0.
A class library holding only views references `Mateu.Uidl` alone.

```csharp
// Program.cs
using System.Reflection;
using Mateu.AspNetCore;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddMateu(Assembly.GetExecutingAssembly());   // scans for [UI]/[App] classes
var app = builder.Build();
app.MapMateu();               // POST /mateu/v3/sync/{route}; MapMateu(ui: "...") also serves the page
app.Run("http://localhost:8080");
```

- Views in another assembly: `AddMateu(typeof(Program).Assembly, typeof(MyView).Assembly)` —
  otherwise their routes are silently not found.
- **To see it in a browser** set `MATEU_UI` (or `MapMateu(ui: ...)`) to the `io.mateu:mateu-vaadin`
  jar of the same version (`https://repo1.maven.org/maven2/io/mateu/mateu-vaadin/<v>/mateu-vaadin-<v>.jar`)
  or its extracted `static/` folder. Without it the server answers the sync API only.
- Fastest start: the generator (VS Code "Mateu: New Project", IntelliJ New Project › Mateu, runtime
  ".NET") or copy `starters/dotnet` from https://github.com/miguelperezcolom/mateu.

## Security

Mateu is the UI. It helps with security; your application is responsible for it.
A new UI is open to anybody. Before anybody else can reach it:

1. add the sign-in rule of the framework: https://mateu.io/deploy/sign-in/ (`GET`, `HEAD` and `OPTIONS` open, everything
   else asks for a sign-in; never decide on the text of the path);
2. put a role on every class a request can open: each page, each crud and its record class, each page a dialog shows, and
   the button that opens that dialog;
3. check in the store or service whose data it is.

Who does what: https://mateu.io/deploy/who-secures-what/

## A screen is a class

```csharp
using System.ComponentModel.DataAnnotations;
using Mateu.Uidl;

[UI("signup-form"), Title("Sign up")]
public class SignupForm
{
    [Required, Section("Identity")] public string Name { get; set; } = "";
    [Required, EmailAddress] public string Email { get; set; } = "";
    [ReadOnly] public string Greeting { get; set; } = "";

    [Button("Say hi")]
    public object Greet()
    {
        Greeting = $"Hi, {Name}";
        return new object[] { this, new Message("Greeted") };  // re-render + toast
    }

    [Toolbar("Save", ButtonStyle = "primary")] public Message Save() => new($"Saved {Name}");
    [Button] public string Cancel() => "/home";                 // a route → navigate
}
```

Public properties are state/fields (type → control: string, int/long, double/decimal, bool,
DateOnly, DateTime, TimeOnly, enum → dropdown, `List<Row>` → grid). Methods are actions; the
JSON action id is the camelCased method name.

## What an action returns

| Return | Effect |
|---|---|
| `void` / `null` | nothing changes on screen |
| `this` (or another routed `[UI]` view) | re-render in place with the new state |
| `new Message("…")` / any other `string` | toast (`MessageVariant.Error` etc. for variants) |
| `Message.Invalid("email", "Already used")` | a field is wrong and only the server can tell: it says so in its place |
| `"/route"` (string starting with `/`) | navigate |
| `Drawer` / `Dialog` | open an overlay; close with `UICommandDto` commands |
| `PageBanner(s)` | banner(s) on the page |
| `new object[] { this, msg, … }` | several effects in one answer |

## Rules that bite

- **Actions are declared** (strict, always on): a wire action id only reaches a public method
  marked `[Button]`, `[Toolbar]`, `[Action]` (no button) or `[Fab]`, or one the view itself
  advertises (a component's `ActionId`, `[OnRowSelected]`, `[SubscribeTo]`). Anything else → 403.
- **Views are per request**: a fresh instance per call. Keep data in a static store or an injected
  service, never in instance state you expect to survive.
- `Crud<T>`: `Fetch` is the only abstract member, but **override `Save` and `Delete`** — their
  defaults refuse with "Not implemented". The id is the `Id` property, else mark it `[Id]`.
- `[Button]`/`[Toolbar]` re-check validation (`[Required]`, `[Range]`…) on the server.
- Mateu does not authenticate: identity comes from `HttpContext.User` (your ASP.NET auth).
- Mixing `using System.ComponentModel;` with `Mateu.Uidl` makes `[ReadOnly]` ambiguous — don't.

## Also

- Route parameters: `[UI("/hotels/:hotelId/rooms")]` fills the `HotelId` property.
- Record page of an `INavigable` listing: the detail's `[Toolbar]` / `[Button]` methods are its buttons.
- Row buttons in a form's list: a settable property of the row, `public ColumnAction Move { get; set; } =
  new("MoveLine", "Move");`, runs the form's `MoveLine(Line row)`.
- `MatrixGrid` (rows × dates): columns, sections and `EditActionId`; editable cells send `_rowId`,
  `_columnId`, `_value`.
- A record that does not exist: answer `null` (or throw `KeyNotFoundException`) from `View` — the not-found page.
- Page width: `[PageWidth(PageWidthStyle.Fixed | FullWidth | EdgeToEdge)]`.
- A wide field in a form: `[Colspan(2)]`.
- Editable listing: `[Hidden, Version] int Version` on the editor stops one user overwriting another (reload/overwrite dialog); `Save` gets the stored version and must increment it.
- Over selected rows: `[ListToolbarButton] Message Assign(List<Row> rows)`. Per-state buttons: `IToolbarSupplier` (`new Button("Start", "start")` runs `Start()`); title: `ITitleSupplier`.
- Refused field: `Message.Invalid("room", "Closed").WithFieldError("from", "Too late")`. Upload: `[FileUpload(".pdf")] string`. Enum value labels: `[Label("Euro")]` on the member.
- `IOptionsSupplier.Options(fieldName)` answers `[]` for fields it does not feed.
- `[Hidden]` on a row property hides its column. A wizard's Finish may answer a route: override `Completion()`.

## References (read on demand)

- [components.md](reference/components.md) — every component and supplier: names, types, defaults,
  closed lists (generated from the sources). Search it before guessing a keyword.
- [views-and-actions.md](reference/views-and-actions.md) — field attributes, layout, validation,
  actions, overlays, events, page decorations.
- [crud-and-listings.md](reference/crud-and-listings.md) — `Crud<T>`, capability listings,
  filters, drawer editing, database pushdown, exports.
- [pages-and-shell.md](reference/pages-and-shell.md) — `[App]` shell + menu + home, wizards,
  archetypes (Dashboard, Welcome, Foldout, ItemOverview, CollectionDetail…), fluent components.
- [hosting-and-testing.md](reference/hosting-and-testing.md) — `AddMateu` options, identity,
  secrets, errors, CORS, YAML specs, how C# differs from Java, xUnit tests.

Canonical docs: https://mateu.io/csharp-user-manual/ · Rosetta (Java ↔ C# ↔ Python):
https://mateu.io/reference/language-rosetta/ · Parity: https://mateu.io/reference/parity/
