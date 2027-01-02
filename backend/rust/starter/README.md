# Mateu starter — Rust

A small [Mateu](https://mateu.io) app in Rust: an **app shell** with a menu, a **home page**, a **CRUD** in memory and
a **form** with its checks and its button. You declare structs; Mateu derives the screens. There is no frontend code.

```bash
cargo run          # the Mateu API on http://localhost:8080
cargo test         # the screens, asked for with no browser
```

The web page is the renderer, a jar on Maven Central. Download it and point `MATEU_UI` at it:

```bash
V=3.12.0
curl -LO https://repo1.maven.org/maven2/io/mateu/mateu-vaadin/$V/mateu-vaadin-$V.jar
MATEU_UI=mateu-vaadin-$V.jar cargo run
```

`MATEU_UI` also takes the `static/` folder of the jar. The app listens on this machine only; `PORT` changes the port.

The crate is not on crates.io yet: this starter uses the sources of the Mateu repository, so it does not build on its
own outside it.

See [`AGENTS.md`](AGENTS.md) for the files and the rules.
