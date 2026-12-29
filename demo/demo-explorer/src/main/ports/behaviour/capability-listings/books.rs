// Filter books by author and page count before viewing, creating or deleting records.
use mateu::prelude::*;
use std::sync::{LazyLock, Mutex};

#[model]
#[derive(Default, Clone)]
pub struct Book { id: String, title: String, author: String, pages: i32 }

#[model]
#[derive(Default)]
pub struct BookFilters { author: String, min_pages: Option<i32>, max_pages: Option<i32> }

static ROWS: LazyLock<Mutex<Vec<Book>>> = LazyLock::new(|| Mutex::new((0..50).map(|i| Book {
    id: format!("B-{}", 100 + i), title: format!("Book {i}"), author: format!("Author {}", i % 10),
    pages: 120 + i * 53 % 900,
}).collect()));

#[ui("/books", title = "Books")]
#[derive(Default)]
pub struct Books;

impl List for Books {
    type Row = Book;
    type Filters = BookFilters;
    fn searchable(&self) -> bool { true }
    async fn search(&self, query: Query<BookFilters>) -> Result<Found<Book>, ActionError> {
        let text = query.text.to_lowercase();
        Ok(ROWS.lock().unwrap().iter().filter(|l| {
            format!("{} {}", l.title, l.author).to_lowercase().contains(&text)
                && l.author.to_lowercase().contains(&query.filters.author.to_lowercase())
                && query.filters.min_pages.is_none_or(|n| l.pages >= n)
                && query.filters.max_pages.is_none_or(|n| l.pages <= n)
        }).cloned().collect::<Vec<_>>().into())
    }
}
impl Navigable for Books {
    type Detail = Book;
    async fn view(&self, id: &str) -> Result<Option<Book>, ActionError> {
        Ok(ROWS.lock().unwrap().iter().find(|l| l.id == id).cloned())
    }
}
impl Creatable for Books {
    type Form = Book;
    async fn creation_form(&self) -> Result<Book, ActionError> { Ok(Book::default()) }
    async fn create(&self, mut form: Book) -> Result<(), ActionError> {
        let mut rows = ROWS.lock().unwrap();
        form.id = format!("B-{}", 100 + rows.len());
        rows.push(form);
        Ok(())
    }
}
impl Deletable for Books {
    async fn delete_all(&self, ids: &[String]) -> Result<(), ActionError> {
        ROWS.lock().unwrap().retain(|l| !ids.contains(&l.id));
        Ok(())
    }
}
