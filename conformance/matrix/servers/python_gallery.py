"""The component gallery served by the Python port (conformance/matrix/README.md).

No view code: every screen is a YAML definition read from MATEU_SPECS_DIR
(conformance/matrix/specs/ui). MATEU_UI names a renderer jar (or its static/ folder) to serve the
page too; without it only the sync API answers (enough for the wire diff).

    cd backend/python && pip install -e .
    MATEU_SPECS_DIR=../../conformance/matrix/specs/ui uvicorn --app-dir ../../conformance/matrix/servers python_gallery:app --port 18831
"""

from __future__ import annotations

from fastapi import FastAPI

from mateu_ui.fastapi import add_mateu

app = FastAPI(title="Mateu gallery (Python)")
add_mateu(app)
