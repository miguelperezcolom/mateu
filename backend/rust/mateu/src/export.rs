//! A list as a file. Mateu gives what goes in it and hands it to the browser; Excel and PDF are written by an exporter of
//! the application's, with the library of its choice. CSV has one of its own.
//!
//! ```
//! use mateu::Pending;
//! use mateu::export::{ExportFormat, ExportedFile, ListingExport, ListingExporter};
//!
//! struct Sheets;
//! impl ListingExporter for Sheets {
//!     fn format(&self) -> ExportFormat {
//!         ExportFormat::Excel
//!     }
//!     fn export<'a>(&'a self, listing: &'a ListingExport) -> Pending<'a, ExportedFile> {
//!         Box::pin(async move { Ok(ExportedFile::new(format!("{} rows", listing.rows.len()))) })
//!     }
//! }
//! # let _ = mateu::Mateu::new().exporter(Sheets).build().unwrap();
//! ```
//! A list says which formats it offers in `ListLook::exports`. One nobody can write has no button.

use crate::component::Json;
use crate::effect::Pending;
use serde_json::Value;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ExportFormat {
    Csv,
    Excel,
    Pdf,
}

impl ExportFormat {
    /// In the order of their buttons.
    pub(crate) const ALL: [Self; 3] = [Self::Csv, Self::Excel, Self::Pdf];

    pub(crate) fn action_id(self) -> &'static str {
        match self {
            Self::Csv => "export-csv",
            Self::Excel => "export-excel",
            Self::Pdf => "export-pdf",
        }
    }
    pub(crate) fn label(self) -> &'static str {
        match self {
            Self::Csv => "Export CSV",
            Self::Excel => "Export Excel",
            Self::Pdf => "Export PDF",
        }
    }
    pub fn filename(self) -> &'static str {
        match self {
            Self::Csv => "export.csv",
            Self::Excel => "export.xlsx",
            Self::Pdf => "export.pdf",
        }
    }
    pub fn media_type(self) -> &'static str {
        match self {
            Self::Csv => "text/csv",
            Self::Excel => "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            Self::Pdf => "application/pdf",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ExportColumn {
    /// The field of the row.
    pub id: String,
    /// As the list says it.
    pub label: String,
}

impl ExportColumn {
    /// What a row has in this column.
    pub fn value<'r>(&self, row: &'r Json) -> &'r Value {
        row.get(&self.id).unwrap_or(&Value::Null)
    }
    /// The same as text, empty for nothing: a choice by its value, a date in ISO.
    pub fn text(&self, row: &Json) -> String {
        said(self.value(row))
    }
}

fn said(value: &Value) -> String {
    match value {
        Value::Null => String::new(),
        Value::String(text) => text.clone(),
        Value::Array(all) => format!("[{}]", all.iter().map(said).collect::<Vec<_>>().join(", ")),
        other => other.to_string(),
    }
}

/// What is written: every row the search and the filters on the screen find, up to 10,000, and only what the caller may read.
#[derive(Debug, Clone)]
pub struct ListingExport {
    pub format: ExportFormat,
    pub title: String,
    /// The ones the list shows, in order.
    pub columns: Vec<ExportColumn>,
    pub rows: Vec<Json>,
    pub search_text: String,
}

/// With no media type or no name, the ones of the format.
#[derive(Debug, Clone, Default)]
pub struct ExportedFile {
    pub content: Vec<u8>,
    pub media_type: Option<String>,
    pub filename: Option<String>,
}

impl ExportedFile {
    pub fn new(content: impl Into<Vec<u8>>) -> Self {
        Self { content: content.into(), ..Self::default() }
    }
    pub fn filename(mut self, name: impl Into<String>) -> Self {
        self.filename = Some(name.into());
        self
    }
    pub fn media_type(mut self, media_type: impl Into<String>) -> Self {
        self.media_type = Some(media_type.into());
        self
    }
}

/// Writes one format. One for CSV takes the place of Mateu's.
pub trait ListingExporter: Send + Sync {
    fn format(&self) -> ExportFormat;
    fn export<'a>(&'a self, listing: &'a ListingExport) -> Pending<'a, ExportedFile>;
}

/// CSV in UTF-8, as RFC 4180 says, with `\n` at the end of each line.
#[derive(Debug, Default)]
pub struct CsvExporter;

/// `-12.5`, `+34`: a number, whatever it starts with.
fn is_plain_number(text: &str) -> bool {
    let digits = |t: &str| !t.is_empty() && t.bytes().all(|b| b.is_ascii_digit());
    let text = text.strip_prefix(['+', '-']).unwrap_or(text);
    text.split_once(['.', ',']).map_or_else(|| digits(text), |(whole, rest)| digits(whole) && digits(rest))
}

/// The cells are what users typed and somebody else opens the file: one a spreadsheet would run stays a text.
fn cell(text: &str) -> String {
    let runs = text.starts_with(['=', '+', '-', '@', '\t', '\r']) && !is_plain_number(text);
    let text = if runs { format!("'{text}") } else { text.into() };
    if text.contains(['"', ',', '\n', '\r']) { format!("\"{}\"", text.replace('"', "\"\"")) } else { text }
}

impl ListingExporter for CsvExporter {
    fn format(&self) -> ExportFormat {
        ExportFormat::Csv
    }
    fn export<'a>(&'a self, listing: &'a ListingExport) -> Pending<'a, ExportedFile> {
        Box::pin(async move {
            let line = |cells: Vec<String>| cells.join(",") + "\n";
            let mut out = line(listing.columns.iter().map(|c| cell(&c.label)).collect());
            for row in &listing.rows {
                out += &line(listing.columns.iter().map(|c| cell(&c.text(row))).collect());
            }
            Ok(ExportedFile::new(out))
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_cell_is_never_a_formula() {
        for (text, written) in [
            ("=1+1", "'=1+1"),
            ("@x", "'@x"),
            ("-2+3", "'-2+3"),
            ("-12.5", "-12.5"),
            ("+34", "+34"),
            ("-1,5", "\"-1,5\""),
            ("-", "'-"),
            ("\tx", "'\tx"),
            ("\rx", "\"'\rx\""),
            ("=\"a\"", "\"'=\"\"a\"\"\""),
            ("plain", "plain"),
        ] {
            assert_eq!(cell(text), written);
        }
    }
}
