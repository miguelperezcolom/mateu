# Serve the shared definitions from the demo directory.
import os
from fastapi import FastAPI
from mateu_ui.fastapi import add_mateu

os.environ["MATEU_SPECS_DIR"] = "src/main/resources/specs/ui"
app = FastAPI()
add_mateu(app)
