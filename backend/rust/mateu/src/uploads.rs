//! Where the files of the `file_upload` fields go. The field keeps a reference (`mateu-file:…`), never the bytes.

use crate::context::RequestContext;
use crate::core::state::random_id;
use crate::definitions::url::encoded;
use crate::effect::{ActionError, Pending};
use serde_json::{Value, json};
use std::fs::{self, File};
use std::io::{ErrorKind, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};

const REFERENCE: &str = "mateu-file:";

/// Bytes that come, or go, a piece at a time; `None` at the end.
pub trait Chunks: Send {
    fn next(&mut self) -> Pending<'_, Option<Vec<u8>>>;
}

/// All of them at once.
pub struct Whole(pub Vec<u8>);
impl Chunks for Whole {
    fn next(&mut self) -> Pending<'_, Option<Vec<u8>>> {
        let piece = Some(std::mem::take(&mut self.0)).filter(|b| !b.is_empty());
        Box::pin(async { Ok(piece) })
    }
}

/// What has been read of an upload, and whether it went over its limit.
#[derive(Debug, Default)]
pub(crate) struct Gauge {
    pub read: AtomicU64,
    pub over: AtomicBool,
}

/// The bytes of a file being uploaded. They can be read once, and past the limit of the field there are none: reading
/// them is an error, and the upload is refused.
pub struct Content<'a> {
    pub(crate) from: &'a mut dyn Chunks,
    pub(crate) gauge: &'a Gauge,
    pub(crate) most: u64,
}

impl std::fmt::Debug for Content<'_> {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        self.gauge.fmt(f)
    }
}

impl Content<'_> {
    /// The next piece; `None` at the end.
    pub async fn next(&mut self) -> Result<Option<Vec<u8>>, ActionError> {
        let Some(piece) = self.from.next().await? else { return Ok(None) };
        let read = self.gauge.read.fetch_add(piece.len() as u64, Ordering::Relaxed) + piece.len() as u64;
        if read > self.most {
            self.gauge.over.store(true, Ordering::Relaxed);
            return Err(std::io::Error::other("the file is larger than its field allows").into());
        }
        Ok(Some(piece))
    }
    /// All of it: for small files.
    pub async fn read(&mut self) -> Result<Vec<u8>, ActionError> {
        let mut out = vec![];
        while let Some(piece) = self.next().await? {
            out.extend(piece);
        }
        Ok(out)
    }
}

/// A file being uploaded. Its name has no folder in it, and its type is one the field accepts.
#[derive(Debug)]
pub struct IncomingFile<'a> {
    pub name: String,
    pub content_type: String,
    /// What the browser says of it.
    pub size: Option<u64>,
    pub content: Content<'a>,
}

/// A file in the store: its id there, and what the user sees of it.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct StoredFile {
    pub id: String,
    pub name: Option<String>,
    pub content_type: Option<String>,
    pub size: Option<u64>,
    /// Where the user opens it: an `http(s)` address.
    pub url: Option<String>,
}

impl StoredFile {
    /// The value of its field.
    pub fn to_value(&self) -> String {
        let size = self.size.map(|s| s.to_string());
        let said = [("name", &self.name), ("type", &self.content_type), ("size", &size), ("url", &self.url)];
        let said = said.into_iter().filter_map(|(key, value)| value.as_deref().filter(|v| !v.is_empty()).map(|v| format!("{key}={}", encoded(v))));
        let said = said.collect::<Vec<_>>().join("&");
        format!("{REFERENCE}{}{}{said}", encoded(&self.id), if said.is_empty() { "" } else { "?" })
    }

    /// The file a value refers to. The value comes from the browser: look the file up in your store, and check that the
    /// caller may have it, before trusting what this says.
    pub fn parse(value: &str) -> Option<Self> {
        let (id, said) = value.strip_prefix(REFERENCE).map(|rest| rest.split_once('?').unwrap_or((rest, "")))?;
        let of = |name: &str| said.split('&').find_map(|pair| pair.strip_prefix(name)?.strip_prefix('=')).map(unescaped);
        Some(Self { id: unescaped(id), name: of("name"), content_type: of("type"), size: of("size").and_then(|s| s.parse().ok()), url: of("url") })
    }

    pub(crate) fn wire(&self) -> Value {
        let size = self.size.map_or(json!(-1), Value::from);
        json!({"id": self.id, "name": self.name, "contentType": self.content_type, "size": size, "url": self.url})
    }
}

/// `%XX` as the bytes they are; a `+` is a `+`.
pub(crate) fn unescaped(text: &str) -> String {
    let bytes = text.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut at = 0;
    while at < bytes.len() {
        let hex = |i: usize| bytes.get(i).and_then(|b| (*b as char).to_digit(16));
        match (bytes[at], hex(at + 1), hex(at + 2)) {
            (b'%', Some(high), Some(low)) => {
                out.push((high * 16 + low) as u8);
                at += 3;
            }
            (byte, ..) => {
                out.push(byte);
                at += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// A file somebody is about to send straight to the store.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UploadRequest {
    pub name: String,
    pub content_type: String,
    pub size: Option<u64>,
}

/// Where the browser sends the bytes of a file, and with what. They do not go through Mateu, nor does its caller's
/// identity go there.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UploadTarget {
    pub url: String,
    /// `PUT`, most of the times.
    pub method: String,
    pub headers: Vec<(String, String)>,
    pub file: StoredFile,
}

/// A stored file, to be sent to who asks for it.
pub struct OpenedFile {
    pub name: String,
    pub content_type: String,
    pub size: Option<u64>,
    pub content: Box<dyn Chunks>,
}

/// Where the files are kept. With one in `Mateu::new().file_storage(…)` a `file_upload` field sends its file there;
/// with none, the file is in the value of the field, as a `data:` URI.
pub trait FileStorage: Send + Sync {
    /// What `file_upload(storage = "…")` names. The one with no name is for the fields that name none.
    fn name(&self) -> &str {
        ""
    }
    fn store<'a>(&'a self, file: IncomingFile<'a>, request: &'a RequestContext) -> Pending<'a, StoredFile>;
    /// Whether the browser can send the bytes straight to the store: it asks `upload_target` first.
    fn direct_uploads(&self) -> bool {
        false
    }
    /// Where to send a file; `None` when this one has to go through Mateu.
    fn upload_target<'a>(&'a self, _upload: UploadRequest, _request: &'a RequestContext) -> Pending<'a, Option<UploadTarget>> {
        Box::pin(async { Ok(None) })
    }
    /// The file of an id, when Mateu serves it (`/mateu/v3/files/<id>`). A link carries no token: the caller is known
    /// only when they are known by a cookie. `None` when there is no such file, or it is not for the caller.
    fn open<'a>(&'a self, _id: &'a str, _request: &'a RequestContext) -> Pending<'a, Option<OpenedFile>> {
        Box::pin(async { Ok(None) })
    }
    /// The public address of this server, when Mateu serves the files of this store: `https://app.example.com`.
    fn served_from(&self) -> Option<&str> {
        None
    }
}

type Readable = dyn Fn(&str, &RequestContext) -> bool + Send + Sync;

/// The files in a folder of this machine: for one instance, or for a folder that all of them share. Each one has an id
/// that cannot be guessed; by default, who has it can read the file.
pub struct LocalFiles {
    folder: PathBuf,
    name: String,
    address: Option<String>,
    readable: Option<Box<Readable>>,
}

impl LocalFiles {
    pub fn new(folder: impl Into<PathBuf>) -> Self {
        Self { folder: folder.into(), name: String::new(), address: None, readable: None }
    }
    /// What `file_upload(storage = "…")` names.
    pub fn named(mut self, name: impl Into<String>) -> Self {
        self.name = name.into();
        self
    }
    /// The public address of this server, `https://app.example.com`: the user can open the files. Without it they are
    /// stored, and only your code reads them.
    pub fn served_from(mut self, address: impl Into<String>) -> Self {
        self.address = Some(address.into());
        self
    }
    /// Who may open a file, by its id.
    pub fn readable_by(mut self, may: impl Fn(&str, &RequestContext) -> bool + Send + Sync + 'static) -> Self {
        self.readable = Some(Box::new(may));
        self
    }
    /// Where the bytes of a file are; nothing for what is not an id of this store.
    pub fn path_of(&self, id: &str) -> Option<PathBuf> {
        let is_one = id.len() == ID && id.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b));
        is_one.then(|| self.folder.join(id)).filter(|path| path.is_file())
    }
    /// Forgets a file. Nothing happens when it is not there.
    pub fn delete(&self, id: &str) -> std::io::Result<()> {
        let Some(path) = self.path_of(id) else { return Ok(()) };
        fs::remove_file(path.with_extension("json")).or_else(|why| if why.kind() == ErrorKind::NotFound { Ok(()) } else { Err(why) })?;
        fs::remove_file(path)
    }
}

/// The length of an id: 32 random bytes.
const ID: usize = 64;

/// A file half written: it goes when the upload does not get to its end.
struct Half(PathBuf);
impl Drop for Half {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}

/// Work on the disk, off the threads that serve the requests where there is a runtime to take it.
async fn blocking<T: Send + 'static>(work: impl FnOnce() -> T + Send + 'static) -> T {
    #[cfg(feature = "axum")]
    if let Ok(runtime) = tokio::runtime::Handle::try_current() {
        return runtime.spawn_blocking(work).await.unwrap_or_else(|why| std::panic::resume_unwind(why.into_panic()));
    }
    work()
}

// The work itself, for `blocking`.
fn read_piece(mut file: &File) -> std::io::Result<Option<Vec<u8>>> {
    let mut piece = vec![0; 64 * 1024];
    let n = file.read(&mut piece)?;
    piece.truncate(n);
    Ok(Some(piece).filter(|p| !p.is_empty()))
}
fn start(folder: &Path, part: PathBuf) -> std::io::Result<(Half, File)> {
    fs::create_dir_all(folder)?;
    let out = File::create_new(&part)?;
    Ok((Half(part), out))
}
fn finish(out: &File, half: &Half, path: &Path, said: &str) -> std::io::Result<()> {
    out.sync_all()?;
    fs::write(path.with_extension("json"), said)?;
    fs::rename(&half.0, path)
}
fn opened(path: &Path) -> std::io::Result<(Value, File, u64)> {
    let said = fs::read(path.with_extension("json")).ok().and_then(|text| serde_json::from_slice(&text).ok()).unwrap_or_default();
    let content = File::open(path)?;
    let size = content.metadata()?.len();
    Ok((said, content, size))
}

struct Pieces(Arc<File>);
impl Chunks for Pieces {
    fn next(&mut self) -> Pending<'_, Option<Vec<u8>>> {
        let file = self.0.clone();
        Box::pin(async {
            let read = blocking(move || read_piece(&file));
            Ok(read.await?)
        })
    }
}

impl FileStorage for LocalFiles {
    fn name(&self) -> &str {
        &self.name
    }
    fn store<'a>(&'a self, mut file: IncomingFile<'a>, _: &'a RequestContext) -> Pending<'a, StoredFile> {
        Box::pin(async move {
            let id = format!("{}{}", random_id(), random_id());
            let (folder, path) = (self.folder.clone(), self.folder.join(&id));
            let part = path.with_extension("part");
            let (half, mut out) = blocking(move || start(&folder, part)).await?;
            let mut size = 0;
            while let Some(piece) = file.content.next().await? {
                size += piece.len() as u64;
                out = blocking(move || out.write_all(&piece).map(|()| out)).await?;
            }
            let said = json!({"name": file.name, "contentType": file.content_type}).to_string();
            blocking(move || finish(&out, &half, &path, &said)).await?;
            Ok(StoredFile { id, name: Some(file.name), content_type: Some(file.content_type), size: Some(size), url: None })
        })
    }
    fn open<'a>(&'a self, id: &'a str, request: &'a RequestContext) -> Pending<'a, Option<OpenedFile>> {
        Box::pin(async move {
            let Some(path) = self.path_of(id).filter(|_| self.address.is_some() && self.readable.as_ref().is_none_or(|may| may(id, request))) else {
                return Ok(None);
            };
            let (said, content, size) = blocking(move || opened(&path)).await?;
            let text = |name: &str, otherwise: &str| said[name].as_str().unwrap_or(otherwise).to_string();
            let (name, content_type) = (text("name", "file"), text("contentType", "application/octet-stream"));
            Ok(Some(OpenedFile { name, content_type, size: Some(size), content: Box::new(Pieces(Arc::new(content))) }))
        })
    }
    fn served_from(&self) -> Option<&str> {
        self.address.as_deref()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_reference_says_what_it_was_made_with() {
        let file = StoredFile {
            id: "a/b 1".into(),
            name: Some("Informe año+1.pdf".into()),
            content_type: Some("application/pdf".into()),
            size: Some(1536),
            url: Some("https://files.example/a?b=c&d".into()),
        };
        let value = "mateu-file:a%2Fb%201?name=Informe%20a%C3%B1o%2B1.pdf&type=application%2Fpdf&size=1536&url=https%3A%2F%2Ffiles.example%2Fa%3Fb%3Dc%26d";
        assert_eq!((file.to_value().as_str(), StoredFile::parse(value)), (value, Some(file)));
        let bare = StoredFile { id: "7".into(), ..StoredFile::default() };
        assert_eq!((bare.to_value().as_str(), StoredFile::parse("mateu-file:7")), ("mateu-file:7", Some(bare)));
        assert_eq!(StoredFile::parse("data:text/plain,x"), None);
        assert_eq!(StoredFile::parse("mateu-file:1?name=a+b%zz%4").unwrap().name.as_deref(), Some("a+b%zz%4"));
    }
}
