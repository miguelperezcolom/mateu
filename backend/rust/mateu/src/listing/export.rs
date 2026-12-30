//! A list as a file: what its search finds, whole, with the columns the caller sees.

use super::lists::Served;
use crate::Model;
use crate::component::Json;
use crate::core::increment::Increment;
use crate::core::view::title_of;
use crate::effect::{ActionError, Forbidden, UiCommand, UserError};
use crate::export::{ExportColumn, ExportFormat, ListingExport};
use serde_json::{Value, json};

/// The most rows of a file.
pub const MAX_ROWS: usize = 10_000;

/// The formats a list offers, in the order of their buttons.
fn offered(list: &dyn Model) -> impl Iterator<Item = ExportFormat> {
    let facets = list.facets();
    let look = facets.crud.map(|c| c.look()).or_else(|| facets.listing.map(|l| l.look())).unwrap_or_default();
    ExportFormat::ALL.into_iter().filter(move |f| look.exports.contains(f))
}

pub fn format_of(action_id: &str) -> Option<ExportFormat> {
    ExportFormat::ALL.into_iter().find(|f| f.action_id() == action_id)
}

pub fn actions(list: &dyn Model) -> Vec<Value> {
    offered(list).map(|f| json!({"id": f.action_id(), "validationRequired": false})).collect()
}

impl Served<'_> {
    /// The formats it offers that somebody writes.
    pub fn export_buttons(&self, list: &dyn Model) -> Vec<Value> {
        let written = offered(list).filter(|f| self.ex.mateu.exporter(*f).is_some());
        written.map(|f| json!({"type": "Button", "label": self.drawing().t(f.label()), "actionId": f.action_id()})).collect()
    }

    pub async fn export(&self, list: &dyn Model, format: ExportFormat, state: &Json) -> Result<Increment, ActionError> {
        if !offered(list).any(|f| f == format) {
            return Err(Forbidden(format!("{} does not offer '{}'", self.meta.name, format.action_id())).into());
        }
        let exporter = self.ex.mateu.exporter(format);
        let exporter = exporter.ok_or_else(|| UserError::titled("Export not available", "This application has no exporter for that format."))?;
        self.ex.ensure_confirmed(Some(self.meta), &[format.action_id()])?;
        let drawing = self.drawing();
        let Some((row, search_text, mut rows)) = self.found(list, state, MAX_ROWS).await? else { return Ok(Increment::default()) };
        rows.truncate(MAX_ROWS);
        let columns = self.shown_columns(&drawing, row).map(|f| ExportColumn { id: f.id.into(), label: drawing.label(None, f) }).collect();
        let listing = ListingExport { format, title: drawing.t(&title_of(list)), columns, rows, search_text };
        let file = exporter.export(&listing).await?;
        let name = file.filename.unwrap_or_else(|| format.filename().into());
        let media_type = file.media_type.unwrap_or_else(|| format.media_type().into());
        Ok(Increment::command(UiCommand::download_file(name, media_type, file.content).wire(&self.ex.rq.initiator)))
    }
}
