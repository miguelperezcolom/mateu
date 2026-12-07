# Mateu for .NET — declare the model, get the UI

[Mateu](https://mateu.io) is a model-driven UI system for business apps. You write plain C# classes
marked `[UI]`; Mateu derives the forms, CRUD screens (list, search, create, edit, delete,
validation), menus, wizards, dashboards and the whole app shell. **No frontend code, no
JavaScript build** — ASP.NET Core serves the screens and a ready-made web renderer draws them.

![A Products CRUD declared in one C# class](https://raw.githubusercontent.com/miguelperezcolom/mateu/master/doc/public/images/docs/first-app/products-crud.png)

▶ 10-minute tour: [Mateu deep dives · 16 · .NET](https://youtu.be/UyPW6d_4Hnk) ·
[docs](https://mateu.io/csharp-user-manual/) ·
[starter project](https://github.com/miguelperezcolom/mateu/tree/master/starters/dotnet)

## Five minutes, from an empty folder

```bash
dotnet new web -n MyApp && cd MyApp
dotnet add package Mateu.AspNetCore
```

`Program.cs`:

```csharp
using Mateu.AspNetCore;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddMateu();          // finds every [UI]/[App] class of the app
var app = builder.Build();
app.MapMateu();
app.Run("http://localhost:8080");
```

`Products.cs` — the model, where its rows live, the CRUD and the app shell:

```csharp
using Mateu.Uidl;
using System.Collections.Concurrent;
using System.ComponentModel.DataAnnotations;

public class Product
{
    [Required, EditableOnlyWhenCreating] public string Id { get; set; } = "";
    [Required] public string Name { get; set; } = "";
    [Range(0, double.MaxValue), Money] public double Price { get; set; }
    public ProductStatus Status { get; set; }
}

public enum ProductStatus { Available, OutOfStock, Discontinued }

[UI("products"), Title("Products")]
public class Products : Crud<Product>
{
    static readonly ConcurrentDictionary<string, Product> db = new();   // view models are per request
    public override IEnumerable<Product> Fetch(string? search) =>
        db.Values.Where(p => string.IsNullOrEmpty(search) || p.Name.Contains(search, StringComparison.OrdinalIgnoreCase));
    public override Product? Get(string id) => db.GetValueOrDefault(id);
    public override void Save(Product p) => db[p.Id] = p;
    public override void Delete(string id) => db.TryRemove(id, out _);
}

[App("My app")]
public class Shell
{
    [MenuItem("Products")] public Products Products() => new();
}
```

The packages answer the Mateu API; the web page is the renderer, a jar on Maven Central (same
version as the packages). Download it and point `MATEU_UI` at it:

```bash
V=3.0.19
curl -LO https://repo1.maven.org/maven2/io/mateu/mateu-vaadin/$V/mateu-vaadin-$V.jar
MATEU_UI=mateu-vaadin-$V.jar dotnet run      # → http://localhost:8080
```

**New** creates, a row opens the record, **Edit** edits; `[Required]` is checked in the browser and
on the server.

## Packages

| Package | Role |
|---|---|
| `Mateu.AspNetCore` | `AddMateu()` / `MapMateu()` for ASP.NET Core — the one to reference; it brings the others |
| `Mateu.Uidl` | Attributes (`[UI]`, `[Section]`, `[Button]`…), fluent components, archetypes, capability interfaces — all a class library of views needs |
| `Mateu.Dtos` | The wire model (`UIIncrementDto`, component DTOs) |
| `Mateu.Core` | The engine (internal): route registry, reflection mapper, action dispatch |

Targets **net10.0**. The same model also runs on Java (Spring Boot, Quarkus, Micronaut, Helidon) and
Python (FastAPI, package `mateu-ui`) — all three emit the same wire (`POST /mateu/v3/sync`), pinned
by a shared conformance corpus, so every Mateu renderer (web, React Native, desktop) draws a .NET
backend unchanged.

## Learn more

- C# user manual: https://mateu.io/csharp-user-manual/
- Coming from Java? Every annotation side by side: https://mateu.io/reference/language-rosetta/
- What each backend supports: https://mateu.io/reference/parity/
- Source, issues and discussions: https://github.com/miguelperezcolom/mateu (`backend/dotnet`) —
  Apache-2.0
