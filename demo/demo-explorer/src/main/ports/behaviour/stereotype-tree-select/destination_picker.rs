// Choose a region at any level and an island from the leaves.
use mateu::prelude::*;

#[ui("/destination", title = "Destination")]
#[derive(Default)]
pub struct DestinationPicker {
    #[field(tree_select)] region: String,
    #[field(tree_select(leaves_only = true))] island: String,
}

impl Page for DestinationPicker {
    fn options(&self, _: &str) -> Vec<wire::OptionDto> {
        let option = |id: &str, label: &str| wire::OptionDto::new().value(id).label(label);
        let leaf = |name: &str| option(&name.to_lowercase(), name);
        vec![
            option("es", "Spain").children(vec![
                option("baleares", "Balearic Islands").children(vec![leaf("Mallorca"), leaf("Menorca")]),
                option("canarias", "Canary Islands").children(vec![leaf("Tenerife"), leaf("Lanzarote")]),
            ]),
            option("pt", "Portugal").children(vec![leaf("Madeira"), leaf("Azores")]),
        ]
    }
}

#[actions]
impl DestinationPicker {
    #[button("Go")]
    fn go(&self) -> Message { Message::new(format!("Region: {} · island: {}", self.region, self.island)) }
}
