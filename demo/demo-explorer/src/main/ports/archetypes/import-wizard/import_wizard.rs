// Import artworks with a required title, an artist and a year.
use mateu::prelude::*;

#[ui("/import-wizard", title = "Import artworks")]
#[derive(Default)]
pub struct ArtworkImport {
    #[field(step = 1, multiline, required)] pasted: String,
    #[field(step = 2, plain_text)] preview: String,
    #[field(step = 3, plain_text)] result: String,
}

impl ArtworkImport {
    fn valid(&self) -> Vec<&str> {
        self.pasted.lines().skip(1).filter(|line| {
            let fields: Vec<_> = line.split(',').map(str::trim).collect();
            fields.len() == 3 && !fields[0].is_empty() && fields[2].parse::<i32>().is_ok()
        }).collect()
    }
}

impl Wizard for ArtworkImport {
    fn step_title(&self, n: i64) -> Option<String> {
        Some(["Paste Title,Artist,Year", "Review", "Result"][(n - 1) as usize].into())
    }
    fn before_step(&mut self, from: i64, _: i64) -> Option<Effect> {
        (from == 1 && self.valid().is_empty())
            .then(|| Message::error("Paste a header and at least one valid row").into())
    }
    fn on_next(&mut self, from: i64, _: i64) {
        if from == 1 { self.preview = self.valid().join("\n"); }
    }
}

#[actions]
impl ArtworkImport {
    #[wizard_completion("Import")]
    fn import(&mut self) {
        self.result = self.valid().join("\n");
    }
}
