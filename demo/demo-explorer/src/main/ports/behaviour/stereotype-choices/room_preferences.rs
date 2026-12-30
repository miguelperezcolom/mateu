// Pick a bed and a floor, then choose an alternative floor with radio buttons.
use mateu::prelude::*;

#[ui("/room-preferences", title = "Room preferences")]
pub struct RoomPreferences {
    bed: String,
    floor: String,
    #[field(use_radio_buttons)] alternative_floor: Option<String>,
}

impl Default for RoomPreferences {
    fn default() -> Self {
        Self { bed: "DOUBLE".into(), floor: "FIRST".into(), alternative_floor: None }
    }
}

impl Page for RoomPreferences {
    fn options(&self, field: &str) -> Vec<wire::OptionDto> {
        let options: &[(&str, &str)] = if field == "bed" {
            &[("SINGLE", "Single"), ("DOUBLE", "Double"), ("TWIN_BEDS", "Twin beds")]
        } else {
            &[("GROUND", "Ground"), ("FIRST", "First"), ("SECOND", "Second"),
              ("THIRD", "Third"), ("FOURTH", "Fourth"), ("TOP", "Penthouse ✨")]
        };
        options.iter().map(|(value, label)| wire::OptionDto::new().value(*value).label(*label)).collect()
    }
}

#[actions]
impl RoomPreferences {
    #[button("Save")]
    fn save(&self) -> Message { Message::new(format!("Bed {}, floor {}", self.bed, self.floor)) }
}
