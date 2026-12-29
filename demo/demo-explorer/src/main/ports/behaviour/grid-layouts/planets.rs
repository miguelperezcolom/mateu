// Compare the same eight planets as cards, a list and a master-detail view.
use mateu::prelude::*;
#[model]
#[derive(Default, Clone)]
pub struct Planet {
    name: String,
    r#type: String,
    distance_au: f64,
    moons: i32,
}

fn rows() -> Vec<Planet> {
    vec![
        Planet { name: "Mercury".into(), r#type: "Rocky".into(), distance_au: 0.39, moons: 0 },
        Planet { name: "Venus".into(), r#type: "Rocky".into(), distance_au: 0.72, moons: 0 },
        Planet { name: "Earth".into(), r#type: "Rocky".into(), distance_au: 1.0, moons: 1 },
        Planet { name: "Mars".into(), r#type: "Rocky".into(), distance_au: 1.52, moons: 2 },
        Planet { name: "Jupiter".into(), r#type: "Gas giant".into(), distance_au: 5.2, moons: 95 },
        Planet { name: "Saturn".into(), r#type: "Gas giant".into(), distance_au: 9.54, moons: 146 },
        Planet { name: "Uranus".into(), r#type: "Ice giant".into(), distance_au: 19.2, moons: 28 },
        Planet { name: "Neptune".into(), r#type: "Ice giant".into(), distance_au: 30.06, moons: 16 },
    ]
}

#[ui("/grid-layouts", title = "Planets as cards")]
#[derive(Default)]
pub struct Planets;

impl List for Planets {
    type Row = Planet;
    type Filters = NoFilters;
    async fn search(&self, _: Query<NoFilters>) -> Result<Found<Planet>, ActionError> { Ok(rows().into()) }
    fn look(&self) -> ListLook {
        ListLook { grid_layouts: ["cards", "list", "masterDetail"].map(String::from).to_vec(), ..ListLook::default() }
    }
}
