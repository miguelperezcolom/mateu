# Mateu starters

The smallest complete Mateu app on each supported runtime: an **app shell** with a menu, a **home
page** and a **CRUD** over a `Product` record backed by an in-memory store — the building blocks
working together, running out of the box — plus the two **YAML-only** flavours: `yaml` (the UI
is data under `specs/ui`, served by Spring Boot, no UI code) and `static` (the same UI bundled into
plain files for a CDN, no backend at all). Copy one directory out of the repository and it builds on
its own — nothing is inherited from this folder.

**They are also the templates of every "New Mateu project" front door** — the IntelliJ New Project
wizard, the VS Code `Mateu: New Project` command and the `io.mateu:mateu-archetype` Maven archetype.
[`generator/new-project.json`](generator/new-project.json) says how a starter becomes your project
(authoring flavour, runtime, renderer, sample, coordinates); [`generator/cases.json`](generator/cases.json)
pins what both generator engines must produce. Change a starter and every front door follows.

Every starter carries an **`AGENTS.md`** (what the project is, its layout, how to run it, the rules
an AI assistant must respect, where the docs are) and a **`CLAUDE.md`** that imports it, so Claude
Code and the tools that read `AGENTS.md` get the same guidance.

| Starter | Runtime | Run | Open |
|---|---|---|---|
| [`spring-mvc`](spring-mvc) | Spring Boot 4 (MVC), Java 21 | `mvn spring-boot:run` | http://localhost:8080 |
| [`spring-webflux`](spring-webflux) | Spring Boot 4 (WebFlux), Java 21 | `mvn spring-boot:run` | http://localhost:8080 |
| [`quarkus`](quarkus) | Quarkus 3, Java 21 | `mvn quarkus:dev` | http://localhost:8080 |
| [`micronaut`](micronaut) | Micronaut 5, Java 25 | `mvn mn:run` | http://localhost:8080 |
| [`helidon-mp`](helidon-mp) | Helidon MP 4, Java 21 | `mvn package && java -jar target/mateu-starter-helidon-mp.jar` | http://localhost:8080 |
| [`dotnet`](dotnet) | ASP.NET Core 10 (C#, .NET 10 SDK) | `MATEU_UI=mateu-vaadin-<version>.jar dotnet run` ([README](dotnet/README.md): where the jar comes from) | http://localhost:8080 |
| [`python`](python) | FastAPI (Python 3.11+) | `pip install -r requirements.txt && MATEU_UI=mateu-vaadin-<version>.jar uvicorn main:app --port 8080` ([README](python/README.md)) | http://localhost:8080 |
| [`typescript`](typescript) | Node 22+ (TypeScript, `@mateu-io/server`) | `npm install && npm start` | sync API on http://localhost:8080; the page too with `MATEU_UI=<mateu-vaadin jar or its static/>` |
| [`rust`](rust) | axum (Rust 1.88+); a form, no CRUD yet | `MATEU_UI=mateu-vaadin-<version>.jar cargo run` ([README](rust/README.md)) | http://localhost:8080 |
| [`yaml`](yaml) | Spring Boot 4 (MVC) serving YAML only | `mvn spring-boot:run` | http://localhost:8080 |
| [`static`](static) | none — a static bundle | `mvn mateu-bundle:dev` (live reload; the finished bundle: `mvn package && npx serve -s target/mateu-bundle`) | http://localhost:3000 |

The Java starters are the [quickstart](https://mateu.io/java-user-manual/start-here/quickstart/)
of the documentation, file for file.

## Which Mateu version

The Java starters depend on the **latest release on Maven Central** through the `mateu.version`
property. To try them against your local checkout of this repository:

```bash
cd backend && mvn install -DskipTests          # installs 0.0.1-MATEU into your local repository
cd ../starters && mvn package -Dmateu.version=0.0.1-MATEU
```

The .NET and Python starters name the published packages (NuGet `Mateu.*`, PyPI `mateu-ui`, pinned to
the same release), so either directory can be copied out of the repository and builds on its own. Their
web page is the renderer jar `io.mateu:mateu-vaadin` of that release, downloaded from Maven Central
and named by `MATEU_UI` (each starter's `README.md` has the three commands); without it they answer
the Mateu API only.
Inside the repository they build against the sources instead: `starters/Directory.Build.targets`
swaps the NuGet references for `backend/dotnet` (`-p:MateuFromSources=false` opts out), and for
Python put the sources first: `PYTHONPATH=../../backend/python uvicorn main:app --port 8080`.

The TypeScript starter resolves `@mateu-io/server` to `backend/typescript` (a `file:` dependency; build
that package first: `cd backend/typescript && npm ci && npm run build`).

The Rust starter uses the crate in `backend/rust` by its path: it is not on crates.io yet, and the "New Mateu project"
generator does not offer it.

## What CI checks

`.github/workflows/examples.yml` compiles every Java starter against the reactor build, boots each
one (`smoke-test.sh`) and checks, on the Mateu action endpoint, that the shell opens on the home page
and that the home page and the products screen answer (for `static`, the bundle on disk), and that a Mateu warning reaches the application's log. Then `drawer-save-test.sh` saves a record from
a drawer in the packaged Spring MVC, WebFlux, Quarkus, Micronaut and Helidon starters. It also builds the .NET starter, runs the Python
starter's test, and packages a set of projects generated by the New Project generator. A starter that
stops compiling fails the PR.

After each release, `.github/workflows/release-smoke.yml` repeats the user's first hour against what
was PUBLISHED: once Maven Central, PyPI and NuGet serve the version it generates a fresh project per
runtime (plus the `yaml` and `static` flavours and the Maven archetype), builds it from the public
registries only, starts it and walks it in headless Chromium — home, products listing, a create round
trip. Run it locally with `scripts/first-hour-smoke.sh --version <released> --runtime spring-mvc`.

## The files that matter

- `Shell.java` — the app shell, mounted at the root: `@UI("")`, a `@Menu` field per screen (Home,
  Products) and `HomeRouteSupplier` naming the page the app opens on.
- `Home.java` — the home page: a `Welcome` with a title, an intro and a "Browse products" call to
  action.
- `Product.java` — the model: a record with bean-validation annotations, `Identifiable`.
- `ProductStore.java` — the `CrudStore<Product>`: where the data lives (swap it for your database).
- `Products.java` — the CRUD: `class Products extends AutoCrud<Product>` + `store()`.

The .NET and Python starters have the same three screens (`Shell`, `Home`, `Products`); the `yaml`
and `static` ones declare them as data (`app.ui.yaml` with `home: home`, `app.yaml`, `home.yaml`,
`products.yaml`).

And in the `pom.xml`, the one thing people get wrong: the Mateu **annotation processor** in
`maven-compiler-plugin`'s `annotationProcessorPaths` (with any other processor you use, such as Lombok). Without it nothing is
generated and every route answers 404.
