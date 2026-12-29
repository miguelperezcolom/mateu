# Run with uvicorn after preparing the template routes from the demo directory.
import os
from fastapi import FastAPI
from mateu_ui.fastapi import add_mateu
from new_artwork import NewArtwork
from artist_record import ArtistRecord
from smk_museum import SmkMuseum
from loan_request import LoanRequest
from water_lilies import WaterLilies

os.environ["MATEU_SPECS_DIR"] = "target/template-servers/python"
app = FastAPI()
add_mateu(app, NewArtwork, ArtistRecord, SmkMuseum, LoanRequest, WaterLilies)
