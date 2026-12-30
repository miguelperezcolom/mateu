// Edit the wall label and keep the last saved copy in memory.
use mateu::prelude::*;
use std::sync::{LazyLock, Mutex};

#[model]
#[derive(Clone)]
pub struct WallLabel {
    #[field(required)] title: String,
    artist: String,
    text: String,
}

impl Default for WallLabel {
    fn default() -> Self {
        Self {
            title: "Water Lilies".into(),
            artist: "Claude Monet, 1906".into(),
            text: "The horizon has gone: only water, reflected sky and the flowers remain.".into(),
        }
    }
}

static STORED: LazyLock<Mutex<WallLabel>> = LazyLock::new(Mutex::default);

#[ui("/editable-view")]
#[derive(Default)]
pub struct WallLabelView;

impl EditableView for WallLabelView {
    type Record = WallLabel;
    async fn load(&self, _: &RequestContext) -> Result<WallLabel, ActionError> {
        Ok(STORED.lock().unwrap().clone())
    }
    async fn save(&self, label: WallLabel, _: &RequestContext) -> Result<(), ActionError> {
        *STORED.lock().unwrap() = label;
        Ok(())
    }
}
