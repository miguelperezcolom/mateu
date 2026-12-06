# Mateu starter — FastAPI (Python)

A complete [Mateu](https://mateu.io) app in two small Python files: an **app shell** with a menu, a
**home page** and a **CRUD** over `Product` (list, search, create, edit, delete, validation). You
declare the model as classes decorated `@ui`; Mateu derives every screen — there is no frontend
code.

▶ Watch it first: [Mateu deep dives · 17 · Python](https://youtu.be/ci8FjPJ4zBE) (Mateu for Python developers).

## Run it

You need Python 3.11 or later. The package (`mateu-ui` on PyPI) answers the Mateu API; the web page
is the renderer, a jar on Maven Central — download the one of the same version as `mateu-ui` in
`requirements.txt` and point `MATEU_UI` at it:

```bash
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt

V=3.0.19
curl -LO https://repo1.maven.org/maven2/io/mateu/mateu-vaadin/$V/mateu-vaadin-$V.jar
MATEU_UI=mateu-vaadin-$V.jar uvicorn main:app --port 8080
```

Open http://localhost:8080 — the shell opens on the home page; **Browse products** (or the Products
tab) opens the CRUD. `MATEU_UI` also takes the jar's extracted `static/` folder, and
`add_mateu(app, views, ui="…")` does the same in code. Without it the server answers the API only.

`pytest -q` runs `test_starter.py`, which drives the screens through the API with no browser.

## The files

| File | What it declares |
|---|---|
| `main.py` | the FastAPI app; `add_mateu(app, views)` serves every view of `views.py` |
| `views.py` | the app shell (`@app` + `@menu_item`), the home page (a `Welcome`) and the `Product` model with its `Crud[Product]` |
| `test_starter.py` | a smoke test of the three screens |

Add a screen: write a class decorated `@ui("my-screen")` and a `@menu_item` method in `Shell`
returning it.

## Next

- Python user manual: https://mateu.io/python-user-manual/
- Coming from Java? Every annotation side by side: https://mateu.io/reference/language-rosetta/
- Working with an AI assistant: `AGENTS.md` (read by Claude Code, Codex, Cursor…) and the Mateu
  Claude Code plugin — https://mateu.io/build-uis-with-ai/
- Source and issues: https://github.com/miguelperezcolom/mateu
