// Search outgoing loans by artwork, borrower or classification.
use mateu::prelude::*;

#[model]
#[derive(Default, Clone)]
pub struct Loan {
    id: String,
    artwork: String,
    classification: String,
    borrower: String,
    #[field(date)] returns: String,
}

#[model]
#[derive(Default)]
pub struct Filters {
    borrower: String,
    classification: String,
    #[field(date)] returns: String,
}

const LOANS: [(&str, &str, &str, &str, &str); 6] = [
    ("L-101", "Water Lilies", "PAINTING", "SMK Copenhagen", "2027-01-15"),
    ("L-102", "The Thinker (cast)", "SCULPTURE", "Cleveland Museum", "2026-12-02"),
    ("L-103", "The Great Wave", "PRINT", "British Museum", "2027-03-30"),
    ("L-104", "Migrant Mother", "PHOTOGRAPH", "MoMA", "2026-11-20"),
    ("L-105", "Self-Portrait", "PAINTING", "Van Gogh Museum", "2027-06-01"),
    ("L-106", "Melencolia I", "PRINT", "Albertina", "2027-02-10"),
];

#[ui("/smart-search-page", title = "Outgoing loans")]
#[derive(Default)]
pub struct LoanFinder;

impl List for LoanFinder {
    type Row = Loan;
    type Filters = Filters;
    fn searchable(&self) -> bool { true }

    async fn search(&self, query: Query<Filters>) -> Result<Found<Loan>, ActionError> {
        let f = query.filters;
        let rows = LOANS.into_iter().filter(|(_, work, kind, who, back)| {
            format!("{work} {who}").to_lowercase().contains(&query.text.to_lowercase())
                && who.to_lowercase().contains(&f.borrower.to_lowercase())
                && kind.to_lowercase().contains(&f.classification.to_lowercase())
                && (f.returns.is_empty() || *back == f.returns)
        }).map(|(id, artwork, classification, borrower, returns)| Loan {
            id: id.into(), artwork: artwork.into(), classification: classification.into(),
            borrower: borrower.into(), returns: returns.into(),
        });
        Ok(rows.collect::<Vec<_>>().into())
    }
}
