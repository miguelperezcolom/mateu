# Mateu starter — ASP.NET Core (C#)

A complete [Mateu](https://mateu.io) app in four small C# files: an **app shell** with a menu, a
**home page** and a **CRUD** over `Product` (list, search, create, edit, delete, validation). You
declare the model as classes marked `[UI]`; Mateu derives every screen — there is no frontend code.

▶ Watch it first: [Mateu deep dives · 16 · .NET](https://youtu.be/UyPW6d_4Hnk) (Mateu for .NET developers).

## Run it

You need the [.NET 10 SDK](https://dotnet.microsoft.com/download). The NuGet packages answer the
Mateu API; the web page is the renderer, a jar on Maven Central — download the one of the same
version as the packages in `MateuStarter.csproj` and point `MATEU_UI` at it:

```bash
V=3.0.19
curl -LO https://repo1.maven.org/maven2/io/mateu/mateu-vaadin/$V/mateu-vaadin-$V.jar
MATEU_UI=mateu-vaadin-$V.jar dotnet run
```

Open http://localhost:8080 — the shell opens on the home page; **Browse products** (or the Products
tab) opens the CRUD. `MATEU_UI` also takes the jar's extracted `static/` folder, and
`app.MapMateu(ui: "…")` does the same in code. Without it the server answers the API only.

`dotnet run --urls http://localhost:5000` (or `MATEU_URL`) listens elsewhere.

## The files

| File | What it declares |
|---|---|
| `Program.cs` | `AddMateu(assembly)` finds every `[UI]`/`[App]` class; `MapMateu()` serves them |
| `Shell.cs` | the app shell: `[App]` title, a `[MenuItem]` per screen, the home route |
| `Home.cs` | the home page: a `Welcome` with a call to action |
| `Products.cs` | the `Product` model (validation from `[Required]`/`[Range]`) and its `Crud<Product>` |

Add a screen: write a class marked `[UI("my-screen")]` and a `[MenuItem]` method in `Shell`
returning it.

## Next

- C# user manual: https://mateu.io/csharp-user-manual/
- Coming from Java? Every annotation side by side: https://mateu.io/reference/language-rosetta/
- Working with an AI assistant: `AGENTS.md` (read by Claude Code, Codex, Cursor…) and the Mateu
  Claude Code plugin — https://mateu.io/build-uis-with-ai/
- Source and issues: https://github.com/miguelperezcolom/mateu
