// One row contains two board items.
use mateu::prelude::*;

#[ui("/museum-board")]
#[derive(Default)]
pub struct MuseumBoard {}

impl Page for MuseumBoard {
    fn component(&self) -> Option<Component> {
        Some(BoardLayout::new(parts![BoardLayoutRow::new(parts![
            BoardLayoutItem::new(Text::new("Admissions")).board_cols(1),
            BoardLayoutItem::new(Text::new("Loans")).board_cols(1),
        ])]).into())
    }
}
