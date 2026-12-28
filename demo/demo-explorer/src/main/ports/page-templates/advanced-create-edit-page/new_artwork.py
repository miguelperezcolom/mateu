# Supply the state and actions for advanced-create-edit-page in routes.yaml.
from mateu_ui.uidl import Message, action


class NewArtwork:
    title: str | None = None
    artist: str | None = None
    year: int | None = None
    classification: str | None = None
    medium: str | None = None
    dimensions: str | None = None
    credit_line: str | None = None

    @action
    def save(self):
        return Message(f"Saved “{self.title}” by {self.artist}")
