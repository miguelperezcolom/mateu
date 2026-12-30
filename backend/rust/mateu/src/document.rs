//! What an action produces to be read or printed: an invoice, a registration card, a report.
//!
//! ```
//! use mateu::Document;
//! use mateu::prelude::*;
//!
//! #[ui("/stay")]
//! #[derive(Default)]
//! struct Stay {}
//!
//! #[actions]
//! impl Stay {
//!     #[toolbar]
//!     fn invoice(&self) -> Document {
//!         Document::pdf("invoice-7.pdf", *b"%PDF-1.7")
//!     }
//! }
//! ```
//! A small one goes in the answer. A large one, one that is made when it is asked for, and one a browser would run
//! (HTML, SVG, XML, scripts) wait in the memory of the process, and are fetched once, within five minutes. Whoever has
//! the address gets it: it is only in the answer to who could run the action. With several instances, the next request
//! of the browser has to reach the same one.

use crate::core::errors;
use crate::effect::{ActionError, Pending};
use base64::Engine;
use base64::engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD};
use serde_json::{Value, json};
use std::collections::VecDeque;
use std::sync::{Mutex, PoisonError};
use std::time::{Duration, Instant};

pub(crate) const PATH: &str = "/mateu/v3/documents/";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Disposition {
    /// Shown: a PDF opens in a tab.
    Inline,
    /// Saved.
    Attachment,
}

impl Disposition {
    fn wire(self) -> &'static str {
        match self {
            Self::Inline => "inline",
            Self::Attachment => "attachment",
        }
    }
}

type Making = Box<dyn FnOnce() -> Pending<'static, Vec<u8>> + Send>;

enum Content {
    Made(Vec<u8>),
    Lazy(Making),
}

/// A file an action answers with, alone or in a `Vec<Effect>` with its messages.
pub struct Document {
    filename: String,
    media_type: String,
    content: Content,
    disposition: Disposition,
    print: bool,
}

impl std::fmt::Debug for Document {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Document").field("filename", &self.filename).field("media_type", &self.media_type).finish_non_exhaustive()
    }
}

impl Document {
    fn of(filename: impl Into<String>, media_type: impl Into<String>, content: Content, disposition: Disposition) -> Self {
        Self { filename: filename.into(), media_type: media_type.into(), content, disposition, print: false }
    }
    /// Shown by the browser.
    pub fn inline(filename: impl Into<String>, media_type: impl Into<String>, content: impl Into<Vec<u8>>) -> Self {
        Self::of(filename, media_type, Content::Made(content.into()), Disposition::Inline)
    }
    /// Saved by the browser.
    pub fn attachment(filename: impl Into<String>, media_type: impl Into<String>, content: impl Into<Vec<u8>>) -> Self {
        Self::of(filename, media_type, Content::Made(content.into()), Disposition::Attachment)
    }
    /// A PDF, shown: the viewer prints it or saves it.
    pub fn pdf(filename: impl Into<String>, content: impl Into<Vec<u8>>) -> Self {
        Self::inline(filename, "application/pdf", content)
    }
    /// Its bytes are made when the browser asks for them, and not if it never does.
    pub fn lazy<F>(filename: impl Into<String>, media_type: impl Into<String>, make: impl FnOnce() -> F + Send + 'static) -> Self
    where
        F: Future<Output = Result<Vec<u8>, ActionError>> + Send + 'static,
    {
        Self::of(filename, media_type, Content::Lazy(Box::new(|| Box::pin(make()))), Disposition::Attachment)
    }
    /// Shown and not saved.
    pub fn show_inline(mut self) -> Self {
        self.disposition = Disposition::Inline;
        self
    }
    /// Saved and not shown.
    pub fn downloaded(mut self) -> Self {
        (self.disposition, self.print) = (Disposition::Attachment, false);
        self
    }
    /// Shown, with the browser's print dialog over it.
    pub fn printed(mut self) -> Self {
        (self.disposition, self.print) = (Disposition::Inline, true);
        self
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub enum Paper {
    #[default]
    A4,
    Letter,
}

/// The page a document is printed on. The texts of the header and the footer have up to three parts, `left|centre|right`,
/// with `{page}`, `{pages}` and `{title}`.
#[derive(Debug, Clone, PartialEq)]
pub struct PageSetup {
    pub paper: Paper,
    pub landscape: bool,
    pub margin_mm: f64,
    pub title: Option<String>,
    pub header: Option<String>,
    pub footer: Option<String>,
}

/// A4 upright, 18 mm of margin and the number of the page at the foot.
impl Default for PageSetup {
    fn default() -> Self {
        Self { paper: Paper::A4, landscape: false, margin_mm: 18.0, title: None, header: None, footer: Some("||{page} / {pages}".into()) }
    }
}

/// HTML into something to print. Mateu has none: the application writes it with the library of its choice, and its
/// actions call it.
pub trait DocumentRenderer: Send + Sync {
    /// What `render` makes.
    fn media_type(&self) -> &str {
        "application/pdf"
    }
    fn render<'a>(&'a self, html: &'a str, setup: &'a PageSetup) -> Pending<'a, Vec<u8>>;
}

/// A document that waits for the browser.
struct Parked {
    token: String,
    document: Document,
    until: Instant,
}

impl Parked {
    fn bytes(&self) -> usize {
        match &self.document.content {
            Content::Made(bytes) => bytes.len(),
            Content::Lazy(_) => 0,
        }
    }
}

/// The ones that wait. There is an end to how many: the oldest goes first.
pub(crate) struct Documents {
    parked: Mutex<VecDeque<Parked>>,
    lasting: Duration,
    in_the_answer: usize,
}

const MOST: usize = 500;
const MOST_BYTES: usize = 256 * 1024 * 1024;

impl Default for Documents {
    fn default() -> Self {
        let number = |name: &str, otherwise: u64| std::env::var(name).ok().and_then(|v| v.trim().parse().ok()).unwrap_or(otherwise);
        Self {
            parked: Mutex::default(),
            lasting: Duration::from_secs(number("MATEU_DOCUMENTS_TTL_SECONDS", 300)),
            in_the_answer: number("MATEU_DOCUMENTS_INLINE_MAX_BYTES", 256 * 1024) as usize,
        }
    }
}

/// What is served of a document: its type, how it is shown and its bytes.
pub(crate) struct Taken {
    pub media_type: String,
    pub disposition: String,
    pub runs: bool,
    pub content: Vec<u8>,
}

impl Documents {
    /// What the browser is told of a document.
    pub fn handed(&self, document: Document, base_url: &str) -> Value {
        let (filename, media_type) = (safe_name(&document.filename), safe_type(&document.media_type));
        let mut out = json!({"filename": filename, "mimeType": media_type, "disposition": document.disposition.wire(), "print": document.print});
        match &document.content {
            Content::Made(bytes) if bytes.len() <= self.in_the_answer && !is_run(&media_type) => out["base64Content"] = STANDARD.encode(bytes).into(),
            _ => out["url"] = format!("{base_url}{PATH}{}", self.park(document)).into(),
        }
        out
    }

    fn park(&self, document: Document) -> String {
        let mut bytes = [0; 32];
        // A token somebody could guess would be worse than no document.
        getrandom::fill(&mut bytes).expect("the system gives no random bytes");
        let token = URL_SAFE_NO_PAD.encode(bytes);
        let mut parked = self.parked.lock().unwrap_or_else(PoisonError::into_inner);
        let now = Instant::now();
        parked.retain(|p| p.until > now);
        parked.push_back(Parked { token: token.clone(), document, until: now + self.lasting });
        // The new one stays, however large it is: it is what the user asked for.
        while parked.len() > MOST || parked.len() > 1 && parked.iter().map(Parked::bytes).sum::<usize>() > MOST_BYTES {
            parked.pop_front();
        }
        token
    }

    /// The document of a token, once.
    pub async fn take(&self, token: &str) -> Result<Option<Taken>, ActionError> {
        let found = {
            let mut parked = self.parked.lock().unwrap_or_else(PoisonError::into_inner);
            parked.iter().position(|p| p.token == token).and_then(|at| parked.remove(at))
        };
        let Some(Parked { document, .. }) = found.filter(|p| p.until > Instant::now()) else { return Ok(None) };
        let media_type = safe_type(&document.media_type);
        let disposition = content_disposition(document.disposition, &document.filename);
        let content = match document.content {
            Content::Made(bytes) => bytes,
            Content::Lazy(make) => errors::caught(async move { make().await }).await?,
        };
        Ok(Some(Taken { runs: is_run(&media_type), media_type, disposition, content }))
    }
}

/// A type the browser runs: never in the origin of the application.
fn is_run(media_type: &str) -> bool {
    let base = media_type.split(';').next().unwrap_or_default().trim().to_lowercase();
    ["text/html", "text/xsl"].contains(&base.as_str()) || ["xml", "svg", "javascript"].iter().any(|kind| base.contains(kind))
}

fn safe_name(name: &str) -> String {
    let unseen = |c: char| {
        c.is_control()
            || matches!(c, '/' | '\\' | '\u{ad}' | '\u{61c}' | '\u{200b}'..='\u{200f}' | '\u{2028}'..='\u{202e}' | '\u{2060}'..='\u{206f}' | '\u{feff}')
    };
    let clean: String = name.chars().map(|c| if unseen(c) { '_' } else { c }).collect();
    let clean: String = clean.trim().trim_start_matches('.').chars().take(200).collect();
    if clean.trim().is_empty() { "document".into() } else { clean }
}

/// The type as it can go in a header; the one of any bytes, for what is not one.
fn safe_type(media_type: &str) -> String {
    let is_word = |word: &str| (1..=127).contains(&word.len()) && word.bytes().all(|b| b.is_ascii_alphanumeric() || b"!#$&^_.+-".contains(&b));
    let is_value = |value: &str| {
        let quoted = value.strip_prefix('"').and_then(|v| v.strip_suffix('"'));
        is_word(value) || quoted.is_some_and(|q| q.len() <= 127 && q.chars().all(|c| !c.is_control() && c.is_ascii() && c != '"' && c != '\\'))
    };
    let mut parts = media_type.trim().split(';').map(str::trim);
    let is_type = parts.next().and_then(|t| t.split_once('/')).is_some_and(|(kind, sub)| is_word(kind) && is_word(sub));
    let is_sound = is_type && parts.all(|p| p.split_once('=').is_some_and(|(name, value)| is_word(name) && is_value(value)));
    if is_sound { media_type.trim().into() } else { "application/octet-stream".into() }
}

fn content_disposition(disposition: Disposition, filename: &str) -> String {
    let clean = safe_name(filename);
    let plain: String = clean.chars().map(|c| if matches!(c, ' '..='~') && !"\"\\%".contains(c) { c } else { '_' }).collect();
    let is_open = |b: u8| b.is_ascii_alphanumeric() || b"!#$&+-.^_`|~".contains(&b);
    let whole: String = clean.bytes().map(|b| if is_open(b) { char::from(b).to_string() } else { format!("%{b:02X}") }).collect();
    format!("{}; filename=\"{plain}\"; filename*=UTF-8''{whole}", disposition.wire())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn token(store: &Documents) -> String {
        let made = store.handed(Document::lazy("x", "text/plain", || async { Ok(b"x".to_vec()) }), "");
        made["url"].as_str().unwrap().rsplit('/').next().unwrap().to_string()
    }

    #[tokio::test]
    async fn they_wait_a_while_and_not_too_many() {
        let store = Documents { lasting: Duration::from_secs(60), ..Documents::default() };
        let all: Vec<_> = (0..=MOST).map(|_| token(&store)).collect();
        assert!(store.take(&all[0]).await.unwrap().is_none());
        assert_eq!(store.take(&all[1]).await.unwrap().unwrap().content, b"x");
        assert!(store.take(&all[1]).await.unwrap().is_none());
        let large = store.handed(Document::pdf("x.pdf", vec![0; MOST_BYTES + 1]), "");
        assert!(store.take(large["url"].as_str().unwrap().rsplit('/').next().unwrap()).await.unwrap().is_some());
        let gone = Documents { lasting: Duration::ZERO, ..Documents::default() };
        assert!(gone.take(&token(&gone)).await.unwrap().is_none());
    }

    #[test]
    fn a_name_or_a_type_does_not_break_a_header() {
        let said = content_disposition(Disposition::Attachment, "../..\r\nä\"b.pdf");
        assert_eq!(said, "attachment; filename=\"_..____b.pdf\"; filename*=UTF-8''_..__%C3%A4%22b.pdf");
        for (said, sent) in [
            ("text/html\r\nX: 1", "application/octet-stream"),
            ("", "application/octet-stream"),
            ("text/plain; charset=utf-8", "text/plain; charset=utf-8"),
            ("text/plain; charset=\"a\nb\"", "application/octet-stream"),
        ] {
            assert_eq!(safe_type(said), sent);
        }
        assert!(["image/svg+xml", "TEXT/HTML; charset=x", "application/xhtml+xml", "text/javascript"].iter().all(|t| is_run(t)) && !is_run("application/pdf"));
    }
}
