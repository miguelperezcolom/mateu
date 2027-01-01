# CRUD and listings (Rust)

A `Crud` gives the list and the forms to create, see, edit and delete a record:

```rust
use mateu::prelude::*;
use std::collections::BTreeMap;
use std::sync::{LazyLock, Mutex, MutexGuard};

#[model]
#[derive(Debug, Clone, Default)]
pub struct Product {
    #[field(generated_value)]
    id: String,
    #[field(required)]
    name: String,
    #[field(min = 0)]
    price: f64,
}

#[ui("/products", title = "Products")]
#[derive(Default)]
pub struct Products {}

impl Crud for Products {
    type Row = Product;

    /// The framework filters, sorts and pages what this answers.
    async fn fetch(&self, _text: &str) -> Result<Vec<Product>, ActionError> {
        Ok(store().values().cloned().collect())
    }

    async fn get(&self, id: &str) -> Result<Option<Product>, ActionError> {
        Ok(store().get(id).cloned())
    }

    async fn save(&self, mut product: Product) -> Result<(), ActionError> {
        let mut store = store();
        if product.id.is_empty() {
            product.id = (store.len() + 1).to_string();
        }
        store.insert(product.id.clone(), product);
        Ok(())
    }

    async fn delete(&self, id: &str) -> Result<(), ActionError> {
        store().remove(id);
        Ok(())
    }
}

fn store() -> MutexGuard<'static, BTreeMap<String, Product>> {
    static STORE: LazyLock<Mutex<BTreeMap<String, Product>>> = LazyLock::new(Default::default);
    STORE.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}
```

With many records implement `List` instead, which searches itself:

```rust
use mateu::prelude::*;

#[model]
#[derive(Default, Clone)]
struct Charge {
    id: String,
    concept: String,
}

#[ui("/pending", title = "Pending")]
#[derive(Default)]
struct Pending;

impl List for Pending {
    type Row = Charge;
    type Filters = NoFilters;

    async fn search(&self, _: Query<NoFilters>) -> Result<Found<Charge>, ActionError> {
        Ok(Vec::<Charge>::new().into())
    }
}
```

A record page with no edit form shows the record's banners and runs its buttons. A bulk button that
needs rows brings the row boxes.
