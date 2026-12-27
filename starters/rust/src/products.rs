//! A CRUD: the list, its search, and the forms to create, see, edit and delete a record come from one struct.

use mateu::prelude::*;
use std::collections::BTreeMap;
use std::sync::{LazyLock, Mutex, MutexGuard};

/// A record: the columns of the list and the fields of its form.
#[model]
#[derive(Debug, Clone, Default)]
pub struct Product {
    /// Generated when it is saved for the first time.
    #[field(generated_value)]
    id: String,
    #[field(required)]
    name: String,
    #[field(min = 0)]
    price: f64,
    available: bool,
}

/// The list. Its fields would say what it is about (`order_id`), and here it has none.
#[ui("/products", title = "Products")]
#[derive(Default)]
pub struct Products {}

impl Crud for Products {
    type Row = Product;

    /// The framework filters, sorts and pages what this answers. With many records, implement `List` instead.
    async fn fetch(&self, _text: &str) -> Result<Vec<Product>, ActionError> {
        Ok(store().values().cloned().collect())
    }

    async fn get(&self, id: &str) -> Result<Option<Product>, ActionError> {
        Ok(id
            .parse()
            .ok()
            .and_then(|id: u32| store().get(&id).cloned()))
    }

    async fn save(&self, mut product: Product) -> Result<(), ActionError> {
        let mut store = store();
        let next = store.keys().last().map_or(1, |last| last + 1);
        let id = product.id.parse().unwrap_or(next);
        product.id = id.to_string();
        store.insert(id, product);
        Ok(())
    }

    async fn delete(&self, id: &str) -> Result<(), ActionError> {
        if let Ok(id) = id.parse() {
            store().remove(&id);
        }
        Ok(())
    }
}

/// In memory, to start with: put your database here.
fn store() -> MutexGuard<'static, BTreeMap<u32, Product>> {
    static STORE: LazyLock<Mutex<BTreeMap<u32, Product>>> = LazyLock::new(|| {
        let product = |id: u32, name: &str, price: f64, available: bool| {
            (
                id,
                Product {
                    id: id.to_string(),
                    name: name.into(),
                    price,
                    available,
                },
            )
        };
        Mutex::new(BTreeMap::from([
            product(1, "Desk lamp", 39.9, true),
            product(2, "Office chair", 189.0, true),
            product(3, "Whiteboard", 75.5, false),
        ]))
    });
    STORE
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}
