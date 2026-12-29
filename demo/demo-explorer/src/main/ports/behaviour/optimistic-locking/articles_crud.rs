// Compare versions before saving and reject stale edits.
use mateu::prelude::*;
use std::sync::{LazyLock, Mutex};

#[model]
#[derive(Default, Clone)]
pub struct Article {
    id: String,
    title: String,
    stock: i32,
    #[field(version)] version: i32,
}

static ROWS: LazyLock<Mutex<Vec<Article>>> = LazyLock::new(|| Mutex::new((0..50).map(|i| Article {
    id: format!("A-{}", 1 + i), title: format!("Article {}", 1 + i), stock: i * 9 % 40, version: 1,
}).collect()));

#[ui("/articles", title = "Articles")]
#[derive(Default)]
pub struct ArticlesCrud;

impl Crud for ArticlesCrud {
    type Row = Article;
    async fn fetch(&self, text: &str) -> Result<Vec<Article>, ActionError> {
        let text = text.to_lowercase();
        Ok(ROWS.lock().unwrap().iter().filter(|r| format!("{} {}", r.id, r.title)
            .to_lowercase().contains(&text)).cloned().collect())
    }
    async fn get(&self, id: &str) -> Result<Option<Article>, ActionError> {
        Ok(ROWS.lock().unwrap().iter().find(|r| r.id == id).cloned())
    }
    async fn save(&self, mut row: Article) -> Result<(), ActionError> {
        let mut rows = ROWS.lock().unwrap();
        if row.id.is_empty() {
            row.id = (1..).map(|i| format!("new-{i}")).find(|id| rows.iter().all(|r| r.id != *id)).unwrap();
        }
        if rows.iter().any(|r| r.id == row.id && r.version != row.version) {
            return Err(UserError::new("Another user changed this article. Reload it before saving.").into());
        }
        row.version += 1;
        if let Some(old) = rows.iter_mut().find(|r| r.id == row.id) { *old = row; } else { rows.push(row); }
        Ok(())
    }
    async fn delete(&self, id: &str) -> Result<(), ActionError> {
        ROWS.lock().unwrap().retain(|r| r.id != id);
        Ok(())
    }
}
