// Search, view, add and remove lending institutions.
use mateu::prelude::*;
use std::sync::{LazyLock, Mutex};

#[model]
#[derive(Default, Clone)]
pub struct Lender {
    id: String,
    name: String,
    city: String,
    active_loans: i32,
}

static ROWS: LazyLock<Mutex<Vec<Lender>>> = LazyLock::new(|| Mutex::new(vec![
    Lender { id: "smk".into(), name: "SMK — Statens Museum for Kunst".into(), city: "Copenhagen".into(), active_loans: 3 },
    Lender { id: "orsay".into(), name: "Musée d'Orsay".into(), city: "Paris".into(), active_loans: 2 },
    Lender { id: "bm".into(), name: "British Museum".into(), city: "London".into(), active_loans: 1 },
]));

#[ui("/crud", title = "Lending institutions")]
#[derive(Default)]
pub struct LenderListing;

impl List for LenderListing {
    type Row = Lender;
    type Filters = NoFilters;
    fn searchable(&self) -> bool { true }
    async fn search(&self, query: Query<NoFilters>) -> Result<Found<Lender>, ActionError> {
        let text = query.text.to_lowercase();
        Ok(ROWS.lock().unwrap().iter().filter(|l| {
            format!("{} {}", l.name, l.city).to_lowercase().contains(&text)
        }).cloned().collect::<Vec<_>>().into())
    }
}
impl Navigable for LenderListing {
    type Detail = Lender;
    async fn view(&self, id: &str) -> Result<Option<Lender>, ActionError> {
        Ok(ROWS.lock().unwrap().iter().find(|l| l.id == id).cloned())
    }
}
impl Creatable for LenderListing {
    type Form = Lender;
    async fn creation_form(&self) -> Result<Lender, ActionError> { Ok(Lender::default()) }
    async fn create(&self, mut form: Lender) -> Result<(), ActionError> {
        form.id = form.name.to_lowercase().chars().filter(char::is_ascii_lowercase).collect();
        ROWS.lock().unwrap().push(form);
        Ok(())
    }
}
impl Deletable for LenderListing {
    async fn delete_all(&self, ids: &[String]) -> Result<(), ActionError> {
        ROWS.lock().unwrap().retain(|l| !ids.contains(&l.id));
        Ok(())
    }
}
