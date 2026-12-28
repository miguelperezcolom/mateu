// Each column reads the matching key from every row.
use mateu::prelude::*;
use serde_json::json;

#[ui("/gallery-grid")]
#[derive(Default)]
pub struct GalleryGrid {}

impl Page for GalleryGrid {
    fn component(&self) -> Option<Component> {
        let columns = parts![
            GridColumn::new("Title").id("title"),
            GridColumn::new("Room").id("room"),
        ];
        let page = json!({
            "content": [
                {"title": "Sunflowers", "room": "Room 12"},
                {"title": "Water Lilies", "room": "Room 14"},
            ],
            "totalElements": 2
        });
        Some(Grid::new(columns).page(page).into())
    }
}
