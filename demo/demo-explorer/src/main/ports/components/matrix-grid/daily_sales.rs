// Two cells follow the same order as the day columns.
use mateu::prelude::*;

#[ui("/daily-sales")]
#[derive(Default)]
pub struct DailySales {}

impl Page for DailySales {
    fn component(&self) -> Option<Component> {
        Some(wire::MatrixGridDto::new()
            .columns(vec![wire::MatrixColumnDto::new().id("mon").label("Mon"),
                          wire::MatrixColumnDto::new().id("tue").label("Tue")])
            .sections(vec![wire::MatrixSectionDto::new().id("tickets").title("Tickets")
                .rows(vec![wire::MatrixRowDto::new().id("sold").label("Sold")
                    .cells(vec![wire::MatrixCellDto::new().value("120"), wire::MatrixCellDto::new().value("95")])])]).into())
    }
}
