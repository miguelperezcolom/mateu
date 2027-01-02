// The booking names its room by resource id.
use mateu::prelude::*;

#[ui("/room-plan")]
#[derive(Default)]
pub struct RoomPlan {}

impl Page for RoomPlan {
    fn component(&self) -> Option<Component> {
        Some(wire::PlanningBoardDto::new().from("2026-11-01").to("2026-11-07")
            .resources(vec![wire::PlanningResourceDto::new().id("102").label("Room 102").group("Deluxe")])
            .blocks(vec![wire::PlanningBlockDto::new().id("b1").resource_id("102").label("Ada")
                .start("2026-11-02").end("2026-11-04")]).into())
    }
}
