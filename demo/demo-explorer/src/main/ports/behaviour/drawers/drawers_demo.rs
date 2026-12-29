// Compare a maximizable drawer, a collapsible bottom drawer and modeless notes.
use mateu::prelude::*;

#[ui("/drawers", title = "Drawers")]
pub struct DrawersDemo {
    note: String,
}

impl Default for DrawersDemo {
    fn default() -> Self {
        Self {
            note: "".into(),
        }
    }
}

#[actions]
impl DrawersDemo {
    #[button("General drawer")]
    fn general_drawer(&self) -> Drawer {
        Drawer::new("Order ORD-1003", Text::new("Status: Open · 9 items · 99.50 € · Placed on 2026-09-23"))
            .subtitle("Margaret Hamilton · Madrid").size("m").maximizable(true)
    }

    #[button("Bottom drawer")]
    fn bottom_drawer(&self) -> Drawer {
        Drawer::new("Activity log", Text::new("09:12 Order created · 09:40 Paid · 11:05 Picked"))
            .position("bottom").collapsible(true)
    }

    #[button("Modeless drawer")]
    fn modeless_drawer(&self) -> Drawer {
        Drawer::new("Side notes", Text::new("No backdrop: you can keep typing in the page behind."))
            .size("s").modeless(true)
    }
}
