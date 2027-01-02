//! The files of the `file_upload` fields: what a field lets its form send, the bytes that come, and the file that goes.

use super::{Http, IDEMPOTENCY_KEY, JSON, Request, Response, is_json};
use crate::BuildError;
use crate::context::{Identity, RequestContext};
use crate::core::errors;
use crate::core::increment::Increment;
use crate::core::seals::Sealer;
use crate::effect::{ActionError, Forbidden, UserError};
use crate::uploads::{Chunks, Content, FileStorage, Gauge, IncomingFile, OpenedFile, StoredFile, UploadRequest, UploadTarget, unescaped};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::sync::atomic::Ordering;
use std::sync::{Mutex, PoisonError};
use std::time::{SystemTime, UNIX_EPOCH};

/// What a field was given to send its file with.
pub const TICKET: &str = "X-Mateu-Upload-Ticket";
/// The name of the file, percent-encoded.
pub const FILE_NAME: &str = "X-Mateu-File-Name";
const UPLOAD: &str = "/mateu/v3/upload";
const FILES: &str = "/mateu/v3/files/";
/// The storage of a field whose file stays in its value.
const INLINE: &str = "inline";
const EIGHT_HOURS: u64 = 8 * 60 * 60;
const MAX_BYTES: u64 = 100 * 1024 * 1024;
const MAX_FILES: usize = 100;
/// The file of a field that has one, and a few that take its place.
const FILES_OF_ONE: usize = 10;
const TICKETS: usize = 10_000;

/// The stores of the application, and how much each form has sent.
#[derive(Default)]
pub struct Uploads {
    pub stores: Vec<Box<dyn FileStorage>>,
    /// Of each ticket, by its digest: the files it has sent and when it sent the last one.
    sent: Mutex<HashMap<[u8; 32], (usize, u64)>>,
    max_bytes: u64,
    max_files: usize,
}

/// What a form may send: signed, for one caller.
struct Ticket {
    storage: String,
    most: u64,
    accept: String,
    multiple: bool,
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

/// The caller with everything they may do: with other roles it is not the same one.
pub fn digest_of(who: Option<&Identity>) -> String {
    let sorted = |names: &[String]| {
        let mut names = names.to_vec();
        names.sort();
        names
    };
    let said = who.map(|w| json!([w.name, sorted(&w.roles), sorted(&w.groups), sorted(&w.scopes), sorted(&w.permissions)]));
    Sha256::digest(said.unwrap_or_default().to_string()).iter().map(|b| format!("{b:02x}")).collect()
}

impl Uploads {
    pub fn new(stores: Vec<Box<dyn FileStorage>>) -> Result<Self, BuildError> {
        for (n, store) in stores.iter().enumerate() {
            if stores[..n].iter().any(|other| other.name() == store.name()) {
                return Err(BuildError(format!("two file storages are called \"{}\"", store.name())));
            }
        }
        let number = |name: &str| std::env::var(name).ok().and_then(|v| v.trim().parse::<u64>().ok()).filter(|n| *n > 0);
        Ok(Self {
            stores,
            sent: Mutex::default(),
            max_bytes: number("MATEU_UPLOADS_MAX_BYTES").unwrap_or(MAX_BYTES),
            max_files: number("MATEU_UPLOADS_MAX_FILES_PER_TICKET").map_or(MAX_FILES, |n| n as usize),
        })
    }

    /// Whether a field names a store there is.
    pub fn knows(&self, storage: Option<&str>) -> bool {
        storage.is_none_or(|name| name.trim().is_empty() || name.trim() == INLINE || self.store(name).is_some())
    }

    /// The store of a name. A field that names none has the one with no name, or the only one.
    fn store(&self, name: &str) -> Option<&dyn FileStorage> {
        let named = self.stores.iter().find(|s| s.name() == name.trim());
        named.or(self.stores.first().filter(|_| name.trim().is_empty() && self.stores.len() == 1)).map(|s| &**s)
    }

    /// One more file of a ticket; `false` when it has sent all it may.
    fn count(&self, ticket: &str, multiple: bool) -> bool {
        let most = if multiple { self.max_files } else { self.max_files.min(FILES_OF_ONE) };
        let mut sent = self.sent.lock().unwrap_or_else(PoisonError::into_inner);
        let key: [u8; 32] = Sha256::digest(ticket).into();
        if sent.len() >= TICKETS && !sent.contains_key(&key) {
            // A ticket lives eight hours: what is older counts nothing.
            let oldest = now().saturating_sub(EIGHT_HOURS);
            sent.retain(|_, (_, last)| *last >= oldest);
            if sent.len() >= TICKETS
                && let Some(oldest) = sent.iter().min_by_key(|(_, (_, last))| *last).map(|(key, _)| *key)
            {
                sent.remove(&oldest);
            }
        }
        let (count, last) = sent.entry(key).or_default();
        *last = now();
        *count += usize::from(*count <= most);
        *count <= most
    }

    /// Gives each field for a file that the caller can write in the answer what it needs to send it.
    pub fn open_the_fields(&self, sealer: &Sealer, request: &RequestContext, answer: &mut Increment) {
        if !self.stores.is_empty() {
            for fragment in &mut answer.fragments {
                self.open_fields(sealer, request, &mut fragment["component"]);
            }
        }
    }

    fn open_fields(&self, sealer: &Sealer, request: &RequestContext, node: &mut Value) {
        match node {
            Value::Array(nodes) => nodes.iter_mut().for_each(|node| self.open_fields(sealer, request, node)),
            Value::Object(members) => {
                if members.get("type").is_some_and(|t| t == "FormField") && members.get("stereotype").is_some_and(|s| s == "fileUpload") {
                    self.open_field(sealer, request, node);
                    return;
                }
                // What a page has inside is data, whatever it looks like.
                for (_, part) in members.iter_mut().filter(|(name, _)| !matches!(name.as_str(), "initialData" | "data" | "state")) {
                    self.open_fields(sealer, request, part);
                }
            }
            _ => {}
        }
    }

    fn open_field(&self, sealer: &Sealer, request: &RequestContext, field: &mut Value) {
        let declared = field["attributes"].as_array().cloned().unwrap_or_default();
        let of = |key: &str| declared.iter().find(|a| a["key"] == key).and_then(|a| a["value"].as_str()).unwrap_or_default();
        if field["readOnly"] == true || of("storage").trim() == INLINE {
            return;
        }
        let Some(store) = self.store(of("storage")) else { return };
        let most = of("maxBytes").trim().parse().ok().filter(|n: &u64| *n > 0).unwrap_or(self.max_bytes);
        let ticket = json!({
            "storage": store.name(), "field": field["fieldId"], "most": most, "accept": of("accept"), "multiple": of("multiple") == "true",
            "until": now() + EIGHT_HOURS,
        });
        let ticket = sealer.seal(&["upload", &digest_of(request.identity.as_ref())], ticket.as_object().unwrap_or(&Default::default()));
        let mut attributes = declared;
        let mut add = |key: &str, value: String| attributes.push(json!({"key": key, "value": value}));
        add("uploadUrl", format!("{}{UPLOAD}", request.base_url));
        add("uploadTicket", ticket);
        if store.direct_uploads() {
            add("uploadDirect", "true".into());
        }
        field["attributes"] = attributes.into();
    }
}

fn error(status: u16, title: &str, text: &str) -> Response {
    Response::new(status).body(JSON, json!({"error": title, "message": text}).to_string())
}

fn size(bytes: u64) -> String {
    let (unit, scale) = match bytes {
        0..1024 => return format!("{bytes} bytes"),
        1024..0x10_0000 => ("KB", 1024),
        0x10_0000..0x4000_0000 => ("MB", 0x10_0000),
        _ => ("GB", 0x4000_0000u64),
    };
    if bytes.is_multiple_of(scale) { format!("{} {unit}", bytes / scale) } else { format!("{:.1} {unit}", bytes as f64 / scale as f64) }
}

fn too_large(most: u64) -> Response {
    error(413, "Too large", &format!("This file is too large (max {}).", size(most)))
}

/// `.pdf`, `image/*` or `application/pdf`: whether one of them is this file's.
fn accepts(accept: &str, name: &str, content_type: &str) -> bool {
    let (name, media) = (name.to_lowercase(), media_of(content_type));
    let mut entries = accept.split(',').map(|e| e.trim().to_lowercase()).filter(|e| !e.is_empty()).peekable();
    entries.peek().is_none()
        || entries.any(|entry| match entry.strip_suffix('*') {
            _ if entry.starts_with('.') => name.ends_with(&entry),
            Some(kind) if kind.ends_with('/') => media.starts_with(kind),
            _ => media == entry,
        })
}

fn media_of(content_type: &str) -> String {
    content_type.split(';').next().unwrap_or_default().trim().to_lowercase()
}

/// What the store is told the file is. When only its name was looked at, what the browser says of it was not.
fn stored_type(accept: &str, name: &str, content_type: &str) -> String {
    let types: Vec<_> = accept.split(',').filter(|e| !e.trim().is_empty() && !e.trim().starts_with('.')).collect();
    if accept.trim().is_empty() || !types.is_empty() && accepts(&types.join(","), "", content_type) {
        return content_type.into();
    }
    match name.rsplit_once('.').map(|(_, extension)| extension.to_lowercase()).unwrap_or_default().as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "bmp" => "image/bmp",
        "svg" => "image/svg+xml",
        "ico" => "image/x-icon",
        "tif" | "tiff" => "image/tiff",
        "pdf" => "application/pdf",
        "txt" => "text/plain",
        "csv" => "text/csv",
        "json" => "application/json",
        "xml" => "application/xml",
        "html" | "htm" => "text/html",
        "css" => "text/css",
        "js" => "text/javascript",
        "md" => "text/markdown",
        "zip" => "application/zip",
        "gz" => "application/gzip",
        "tar" => "application/x-tar",
        "doc" => "application/msword",
        "docx" => "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "xls" => "application/vnd.ms-excel",
        "xlsx" => "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "ppt" => "application/vnd.ms-powerpoint",
        "pptx" => "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "mp3" => "audio/mpeg",
        "wav" => "audio/wav",
        "mp4" => "video/mp4",
        "webm" => "video/webm",
        "mov" => "video/quicktime",
        _ => "application/octet-stream",
    }
    .into()
}

/// The name alone, with no folder: a store that writes by name stays in its folder.
fn bare(name: &str) -> String {
    let name = name.rsplit(['/', '\\']).next().unwrap_or_default();
    let name: String = name.chars().filter(|c| !c.is_ascii_control()).collect();
    match name.trim() {
        "" | "." | ".." => "file".into(),
        name => name.into(),
    }
}

fn type_or_bytes(said: Option<&str>) -> String {
    said.map(str::trim).filter(|t| !t.is_empty()).unwrap_or("application/octet-stream").into()
}

impl Http {
    pub(super) fn context(&self, request: &Request) -> RequestContext {
        RequestContext {
            identity: request.identity.clone(),
            locale: super::language(request.header("accept-language")),
            base_url: self.base_url.clone(),
            idempotency_key: request.header(IDEMPOTENCY_KEY).map(String::from),
            step_up_proof: request.header(super::STEP_UP).map(String::from),
            session_id: request.header(super::SESSION).map(String::from),
            client_address: request.address.clone(),
            correlation_id: self.correlation(request),
            ..RequestContext::default()
        }
    }

    /// The ticket of a request and its store, or why there is none.
    fn ticket(&self, request: &Request) -> Result<(Ticket, &dyn FileStorage), Response> {
        let refused = || error(403, "Forbidden", "This upload is not allowed.");
        let said = request.header(TICKET).ok_or_else(refused)?;
        let said = self.mateu.sealer().open(&["upload", &digest_of(request.identity.as_ref())], said).ok_or_else(refused)?;
        if said.get("until").and_then(Value::as_u64).is_none_or(|until| until <= now()) {
            return Err(refused());
        }
        let text = |name: &str| said.get(name).and_then(Value::as_str).unwrap_or_default().to_string();
        let ticket = Ticket {
            storage: text("storage"),
            most: said.get("most").and_then(Value::as_u64).unwrap_or(0),
            accept: text("accept"),
            multiple: said.get("multiple") == Some(&Value::Bool(true)),
        };
        let store = self.mateu.uploads().store(&ticket.storage).ok_or_else(|| error(404, "Not found", "Uploads are not available."))?;
        Ok((ticket, store))
    }

    /// What went wrong in the store. A bug is logged: what it says is not for the browser.
    fn failed(&self, why: &ActionError, reference: &str) -> Response {
        if why.find::<Forbidden>().is_some() {
            return error(403, "Forbidden", "This upload is not allowed.");
        }
        let (title, text) = match why.find::<UserError>() {
            Some(own) => (own.title.clone().filter(|t| !t.is_empty()).unwrap_or_else(|| "Error".into()), own.message.clone()),
            None => {
                errors::logged(&self.mateu, why, "upload", reference);
                ("Something went wrong".into(), format!("An unexpected error occurred. Reference: {reference}"))
            }
        };
        error(500, &title, &text)
    }

    /// The bytes of a file, on their way to its store.
    pub(super) async fn upload(&self, request: &Request, body: &mut dyn Chunks) -> Response {
        let (ticket, store) = match self.ticket(request) {
            Ok(found) => found,
            Err(refused) => return refused,
        };
        let name = bare(&unescaped(request.header(FILE_NAME).unwrap_or_default()));
        let content_type = type_or_bytes(request.header("content-type"));
        if !accepts(&ticket.accept, &name, &content_type) {
            return error(415, "Not accepted", "This type of file is not accepted.");
        }
        let said = request.header("content-length").and_then(|l| l.trim().parse::<u64>().ok());
        if said.is_some_and(|size| size > ticket.most) {
            return too_large(ticket.most);
        }
        if !self.counts(request, &ticket) {
            return too_many();
        }
        let context = self.context(request);
        let gauge = Gauge::default();
        let content = Content { from: body, gauge: &gauge, most: ticket.most };
        let content_type = stored_type(&ticket.accept, &name, &content_type);
        let stored = errors::caught(store.store(IncomingFile { name, content_type, size: said, content }, &context)).await;
        if gauge.over.load(Ordering::Relaxed) {
            return too_large(ticket.most);
        }
        match stored {
            Ok(mut file) => {
                file.size = file.size.or(Some(gauge.read.load(Ordering::Relaxed)));
                self.address(store, &mut file);
                Response::new(200).body(JSON, json!({"value": file.to_value(), "file": file.wire()}).to_string())
            }
            Err(why) => self.failed(&why, &context.correlation_id),
        }
    }

    fn counts(&self, request: &Request, ticket: &Ticket) -> bool {
        self.mateu.uploads().count(request.header(TICKET).unwrap_or_default(), ticket.multiple)
    }

    fn address(&self, store: &dyn FileStorage, file: &mut StoredFile) {
        if let Some(server) = store.served_from().filter(|_| file.url.is_none()) {
            file.url = Some(format!("{}{}{FILES}{}", server.trim_end_matches('/'), self.base_url, crate::definitions::url::encoded(&file.id)));
        }
    }

    /// Where the browser sends a file that does not go through here.
    pub(super) async fn upload_target(&self, request: &Request) -> Response {
        let (ticket, store) = match self.ticket(request) {
            Ok(found) => found,
            Err(refused) => return refused,
        };
        let body = Some(&request.body[..]).filter(|b| !b.trim_ascii().is_empty()).unwrap_or(b"{}");
        let asked = serde_json::from_slice::<Value>(body).ok().filter(|b| b.is_object() && is_json(request.header("content-type")));
        let Some(asked) = asked else { return error(400, "Bad request", "The upload request is not valid JSON.") };
        let name = bare(asked["name"].as_str().unwrap_or_default());
        let content_type = type_or_bytes(asked["contentType"].as_str());
        if !accepts(&ticket.accept, &name, &content_type) {
            return error(415, "Not accepted", "This type of file is not accepted.");
        }
        let said = asked["size"].as_u64();
        if said.is_some_and(|size| size > ticket.most) {
            return too_large(ticket.most);
        }
        if !store.direct_uploads() {
            return error(404, "Not found", "Uploads are not available.");
        }
        if !self.counts(request, &ticket) {
            return too_many();
        }
        let context = self.context(request);
        let content_type = stored_type(&ticket.accept, &name, &content_type);
        match errors::caught(store.upload_target(UploadRequest { name, content_type, size: said }, &context)).await {
            Ok(Some(UploadTarget { url, method, headers, file })) => {
                let headers: serde_json::Map<_, _> = headers.into_iter().map(|(name, value)| (name, value.into())).collect();
                let method = if method.is_empty() { "PUT".into() } else { method };
                Response::new(200)
                    .body(JSON, json!({"url": url, "method": method, "headers": headers, "value": file.to_value(), "file": file.wire()}).to_string())
            }
            Ok(None) => error(404, "Not found", "Uploads are not available."),
            Err(why) => self.failed(&why, &context.correlation_id),
        }
    }

    /// A stored file. What came from a user is never a page of this server: it is shown only when it is a picture, and
    /// runs nothing.
    pub(super) async fn file(&self, request: &Request, id: &str) -> (Response, Option<Box<dyn Chunks>>) {
        let context = self.context(request);
        let id = unescaped(id);
        for store in self.mateu.uploads().stores.iter().filter(|s| s.served_from().is_some()) {
            let OpenedFile { name, content_type, size, content } = match errors::caught(store.open(&id, &context)).await {
                Ok(Some(file)) => file,
                Ok(None) => continue,
                Err(why) => return (self.failed(&why, &context.correlation_id), None),
            };
            let media = media_of(&content_type);
            let is_picture = matches!(media.as_str(), "image/png" | "image/jpeg" | "image/gif" | "image/webp" | "image/bmp");
            let is_header = |c: char| c.is_ascii_graphic() || c == ' ';
            let mut response = Response::new(200)
                .with("Content-Type", if media.chars().all(is_header) && media.contains('/') { &media } else { "application/octet-stream" })
                .with(
                    "Content-Disposition",
                    format!("{}; filename*=UTF-8''{}", if is_picture { "inline" } else { "attachment" }, crate::definitions::url::encoded(&bare(&name))),
                )
                .with("Cache-Control", "private, no-store")
                .with("Content-Security-Policy", "default-src 'none'; sandbox")
                .with("X-Content-Type-Options", "nosniff")
                .with("Referrer-Policy", "no-referrer");
            if let Some(size) = size {
                response = response.with("Content-Length", size.to_string());
            }
            return (response, (request.method != "HEAD").then_some(content));
        }
        (Response::new(404), None)
    }
}

fn too_many() -> Response {
    error(429, "Too many uploads", "This form has sent too many files. Reload the page to upload more.")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn what_a_field_accepts() {
        assert!(accepts("", "x", "a/b") && accepts(".PDF, image/*", "a.pdf", "x/y") && accepts(".pdf,image/*", "a", "Image/PNG; q=1"));
        assert!(accepts("application/pdf", "a", "application/pdf") && !accepts(".pdf,image/*", "a.pdf.exe", "imagex/png"));
        // By its name alone, what the browser says it is was not looked at.
        assert_eq!(stored_type(".png", "a.PNG", "text/html"), "image/png");
        assert_eq!(stored_type(".xyz", "a.xyz", "text/html"), "application/octet-stream");
        assert_eq!(stored_type(".png,image/*", "a.png", "image/gif"), "image/gif");
        assert_eq!(stored_type("", "a.png", "text/html"), "text/html");
    }

    #[test]
    fn names_and_sizes() {
        for (said, name) in [("../../etc/x.txt", "x.txt"), ("c:\\dir\\y.txt", "y.txt"), ("a/..", "file"), (" \u{7}", "file"), ("año.pdf", "año.pdf")] {
            assert_eq!(bare(said), name);
        }
        let sizes = [(1023, "1023 bytes"), (1024, "1 KB"), (1536, "1.5 KB"), (20 << 20, "20 MB"), (3 << 30, "3 GB")];
        assert!(sizes.iter().all(|(bytes, text)| size(*bytes) == *text));
    }
}
