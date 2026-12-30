# Supply the state and actions for collection-detail-page in routes.yaml.
from mateu_ui.uidl import PostHydrationHandler


class ArtistRecord(PostHydrationHandler):
    id: str | None = None
    name: str | None = None
    nationality: str | None = None
    lived: str | None = None
    works: int = 0
    bio: str | None = None

    def on_hydrated(self):
        artists = {
            "monet": ("Claude Monet", "French", "1840–1926", 14,
                "Founder of Impressionism; painted the water lilies of Giverny for thirty years."),
            "hokusai": ("Katsushika Hokusai", "Japanese", "1760–1849", 9,
                "Ukiyo-e master, best known for the Thirty-six Views of Mount Fuji."),
            "kahlo": ("Frida Kahlo", "Mexican", "1907–1954", 3,
                "Self-portraits that mix Mexican folk art with surrealism."),
            "durer": ("Albrecht Dürer", "German", "1471–1528", 22,
                "Painter and printmaker of the Northern Renaissance."),
        }
        if self.id in artists:
            self.name, self.nationality, self.lived, self.works, self.bio = artists[self.id]
