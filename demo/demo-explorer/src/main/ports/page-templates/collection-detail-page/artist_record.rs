// Serve the model on its own route alongside the YAML template.
use mateu::prelude::*;

#[ui("/models/collection-detail-page/:id", title = "Artists", read_only)]
#[derive(Default)]
pub struct ArtistRecord {
    id: String,
    name: String,
    nationality: String,
    lived: String,
    works: i64,
    bio: String,
}

impl Page for ArtistRecord {
    fn opened(&mut self, _: &RequestContext) {
        let (name, country, lived, works, bio) = match self.id.as_str() {
            "monet" => ("Claude Monet", "French", "1840–1926", 14,
                "Founder of Impressionism; painted the water lilies of Giverny for thirty years."),
            "hokusai" => ("Katsushika Hokusai", "Japanese", "1760–1849", 9,
                "Ukiyo-e master, best known for the Thirty-six Views of Mount Fuji."),
            "kahlo" => ("Frida Kahlo", "Mexican", "1907–1954", 3,
                "Self-portraits that mix Mexican folk art with surrealism."),
            "durer" => ("Albrecht Dürer", "German", "1471–1528", 22,
                "Painter and printmaker of the Northern Renaissance."),
            _ => return,
        };
        self.name = name.into();
        self.nationality = country.into();
        self.lived = lived.into();
        self.works = works;
        self.bio = bio.into();
    }
}
