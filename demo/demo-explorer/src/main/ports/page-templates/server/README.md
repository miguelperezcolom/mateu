# Serve the museum templates

Start in `demo/demo-explorer`. Run `python3 src/main/ports/page-templates/server/prepare.py` to copy the original YAML files and write a route table for each SDK under `target/template-servers`. Run one server at a time on port 8594 with the demo directory as the working directory.

- Python with mateu-ui and FastAPI installed — `python -m uvicorn app:app --app-dir target/template-servers --port 8594`.
- TypeScript with @mateu-io/server — compile `app.ts` with its relative imports using the backend's decorator settings. Run the resulting app.js with Node.
- C# — include Program.cs and the five sibling model files in a Mateu.AspNetCore application.
- Rust — copy the contents of `target/template-servers/rust-src` to an external Cargo project’s `src` directory. Use mateu with axum enabled and tokio with macros and rt. The Rust loader rejects routes that bind a view model and a layout together. The server exposes the five models under `/models/` and the YAML layouts under `/x/page-templates/`.

The templates share the original URLs for REST rows. Route `/explorer-api` to the Explorer's MuseumApi for the three pages that query it. To exercise the sync endpoint without a renderer, start a server, then run `python3 e2e/template-probe.py` (add `--separate-models` for Rust).
