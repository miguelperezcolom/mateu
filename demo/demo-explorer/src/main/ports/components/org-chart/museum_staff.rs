// The director is the root and the curator reports to her.
use mateu::prelude::*;

#[ui("/museum-staff")]
#[derive(Default)]
pub struct MuseumStaff {}

impl Page for MuseumStaff {
    fn component(&self) -> Option<Component> {
        Some(wire::OrgChartDto::new().root(
            wire::OrgNodeDto::new().id("1").title("Ada").subtitle("Director")
                .children(vec![wire::OrgNodeDto::new().id("2").title("Sam").subtitle("Curator")])
        ).into())
    }
}
