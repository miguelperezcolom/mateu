// Open the detail of a selected room using its identifier.
use mateu::prelude::*;
#[model]
#[derive(Default, Clone)]
pub struct Room {
    id: String,
    r#type: String,
    status: String,
}

fn rows() -> Vec<Room> {
    vec![
        Room { id: "101".into(), r#type: "Single".into(), status: "Ready".into() },
        Room { id: "214".into(), r#type: "Sea-view double".into(), status: "Occupied".into() },
        Room { id: "305".into(), r#type: "Suite".into(), status: "Cleaning".into() },
    ]
}

#[ui("/row-route", title = "Rooms")]
#[derive(Default)]
pub struct RoomList;

impl List for RoomList {
    type Row = Room;
    type Filters = NoFilters;
    async fn search(&self, _: Query<NoFilters>) -> Result<Found<Room>, ActionError> { Ok(rows().into()) }
}

impl Navigable for RoomList {
    type Detail = Room;
    async fn view(&self, id: &str) -> Result<Option<Room>, ActionError> {
        Ok(rows().into_iter().find(|r| r.id == id))
    }
}
