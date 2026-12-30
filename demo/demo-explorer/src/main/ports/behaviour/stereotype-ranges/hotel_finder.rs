// Filter hotels by nightly price, opening date and board.
use mateu::prelude::*;
use chrono::NaiveDate;

#[derive(Choices, Clone, Debug, Default)]
enum Board { #[default] RoomOnly, Breakfast, HalfBoard, AllInclusive }

#[model]
#[derive(Default, Clone)]
pub struct Hotel {
    name: String,
    #[field(range_filter)] price: f64,
    opened_on: NaiveDate,
    board: Board,
}

fn hotels() -> Vec<Hotel> {
    let hotel = |name: &str, price, date: &str, board| Hotel {
        name: name.into(), price, opened_on: date.parse().unwrap(), board,
    };
    vec![
        hotel("Sea Breeze", 89.0, "2015-05-01", Board::Breakfast),
        hotel("Old Town Inn", 65.0, "1998-03-12", Board::RoomOnly),
        hotel("Palm Resort", 210.0, "2021-06-20", Board::AllInclusive),
        hotel("Harbour View", 140.0, "2010-09-09", Board::HalfBoard),
        hotel("Mountain Lodge", 120.0, "2005-11-30", Board::HalfBoard),
    ]
}

#[ui("/stereotype-ranges", title = "Hotels")]
#[derive(Default)]
pub struct HotelFinder;

impl Crud for HotelFinder {
    type Row = Hotel;
    fn id_of(&self, h: &Hotel) -> Option<String> { Some(h.name.clone()) }
    fn can_create(&self) -> bool { false }
    fn can_edit(&self) -> bool { false }
    fn can_delete(&self) -> bool { false }
    async fn fetch(&self, _: &str) -> Result<Vec<Hotel>, ActionError> { Ok(hotels()) }
    async fn get(&self, id: &str) -> Result<Option<Hotel>, ActionError> {
        Ok(hotels().into_iter().find(|h| h.name == id))
    }
    async fn save(&self, _: Hotel) -> Result<(), ActionError> { Err(UserError::new("Read only").into()) }
    async fn delete(&self, _: &str) -> Result<(), ActionError> { Err(UserError::new("Read only").into()) }
}
