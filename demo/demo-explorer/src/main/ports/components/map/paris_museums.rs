// The two markers use latitude and longitude in degrees.
use mateu::prelude::*;

#[ui("/paris-museums")]
#[derive(Default)]
pub struct ParisMuseums {}

impl Page for ParisMuseums {
    fn component(&self) -> Option<Component> {
        Some(wire::MapDto::new().markers(vec![
            wire::MapMarkerDto::new().id("louvre").latitude(48.8606).longitude(2.3376).label("Louvre"),
            wire::MapMarkerDto::new().id("orsay").latitude(48.8600).longitude(2.3266).label("Musée d'Orsay"),
        ]).into())
    }
}
