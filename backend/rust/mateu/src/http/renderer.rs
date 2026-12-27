//! The files of a web renderer: its jar (`io.mateu:mateu-vaadin`), read in place, or the `static/` folder in it.

use miniz_oxide::inflate::decompress_to_vec_with_limit;
use std::collections::HashMap;
use std::fs::File;
use std::io::{Error, ErrorKind, Read, Result, Seek, SeekFrom};
use std::path::{Path, PathBuf};

const INDEX: &str = "_index.html";
const FOLDER: &str = "static/";
/// The largest file that is served.
const MAX_FILE: u64 = 64 * 1024 * 1024;
const MAX_DIRECTORY: u64 = 32 * 1024 * 1024;

#[derive(Debug, Clone)]
struct Packed {
    deflated: bool,
    crc: u32,
    packed: u64,
    size: u64,
    at: u64,
}

#[derive(Debug)]
pub struct Renderer {
    path: PathBuf,
    /// The files of the jar; `None` for a folder.
    jar: Option<HashMap<String, Packed>>,
}

/// A file ready to be served.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Served {
    pub bytes: Vec<u8>,
    pub gzipped: bool,
    pub etag: String,
}

fn wrong(why: impl Into<String>) -> Error {
    Error::new(ErrorKind::InvalidData, why.into())
}

fn number(bytes: &[u8], at: usize, length: usize) -> Result<u64> {
    let bytes = bytes.get(at..at + length).ok_or_else(|| wrong("the jar is cut short"))?;
    Ok(bytes.iter().rev().fold(0, |n, b| n << 8 | u64::from(*b)))
}

fn slice(file: &mut File, at: u64, length: u64) -> Result<Vec<u8>> {
    let mut out = vec![];
    file.seek(SeekFrom::Start(at))?;
    file.take(length).read_to_end(&mut out)?;
    if out.len() as u64 == length { Ok(out) } else { Err(wrong("the jar is cut short")) }
}

/// The directory of a zip, which is at its end.
fn directory(file: &mut File) -> Result<HashMap<String, Packed>> {
    const END: &[u8] = b"PK\x05\x06";
    const ENTRY: u64 = 0x0201_4b50;
    let size = file.metadata()?.len();
    let tail = size.min(22 + 65_535);
    let tail = slice(file, size - tail, tail)?;
    let end = tail.windows(4).rposition(|w| w == END).ok_or_else(|| wrong("it is not a jar"))?;
    let (count, length, at) = (number(&tail, end + 10, 2)?, number(&tail, end + 12, 4)?, number(&tail, end + 16, 4)?);
    if length > MAX_DIRECTORY {
        return Err(wrong("the directory of the jar is too big"));
    }
    let entries = slice(file, at, length)?;
    let mut out = HashMap::new();
    let mut at = 0;
    for _ in 0..count {
        let of = |offset: usize, length: usize| number(&entries, at + offset, length);
        if of(0, 4)? != ENTRY {
            return Err(wrong("the directory of the jar cannot be read"));
        }
        let (name_length, extra, comment) = (of(28, 2)? as usize, of(30, 2)? as usize, of(32, 2)? as usize);
        let name = entries.get(at + 46..at + 46 + name_length).ok_or_else(|| wrong("the jar is cut short"))?;
        let entry = Packed { deflated: of(10, 2)? == 8, crc: of(16, 4)? as u32, packed: of(20, 4)?, size: of(24, 4)?, at: of(42, 4)? };
        if let Some(name) = std::str::from_utf8(name).ok().and_then(|n| n.strip_prefix(FOLDER)).filter(|n| !n.is_empty() && !n.ends_with('/'))
            && matches!(of(10, 2)?, 0 | 8)
        {
            out.insert(name.to_string(), entry);
        }
        at += 46 + name_length + extra + comment;
    }
    Ok(out)
}

/// The path of a file under the renderer; `None` for one that would leave it.
fn inside(path: &str) -> Option<&str> {
    let path = path.strip_prefix('/').unwrap_or(path);
    let safe = !path.contains(['\\', '\0', ':', '%']) && path.split('/').all(|s| !s.is_empty() && !s.starts_with('.'));
    safe.then_some(path)
}

impl Renderer {
    pub fn at(path: &Path) -> Result<Self> {
        let jar = if path.is_file() { Some(directory(&mut File::open(path)?)?) } else { None };
        // A folder is compared once its links are followed: what a link in it leads to is not in it.
        let out = Self { path: path.canonicalize()?, jar };
        match out.index() {
            Ok(_) => Ok(out),
            Err(_) => Err(wrong(format!("there is no {INDEX}: it takes the jar of io.mateu:mateu-vaadin (or another web renderer) or its static/ folder"))),
        }
    }

    /// The page, before it is made the one of this application.
    pub fn index(&self) -> Result<String> {
        let file = self.serve(INDEX, false)?.ok_or(ErrorKind::NotFound)?;
        String::from_utf8(file.bytes).map_err(|_| wrong("the page is not UTF-8"))
    }

    pub fn serve(&self, path: &str, gzip: bool) -> Result<Option<Served>> {
        let Some(name) = inside(path) else { return Ok(None) };
        match &self.jar {
            Some(files) => files.get(name).map(|entry| self.unpacked(entry, gzip)).transpose(),
            None => self.of_the_folder(name),
        }
    }

    fn unpacked(&self, entry: &Packed, gzip: bool) -> Result<Served> {
        const LOCAL: u64 = 0x0403_4b50;
        if entry.size > MAX_FILE || entry.packed > MAX_FILE {
            return Err(wrong("the file is too big"));
        }
        let mut file = File::open(&self.path)?;
        let header = slice(&mut file, entry.at, 30)?;
        if number(&header, 0, 4)? != LOCAL {
            return Err(wrong("the jar has changed"));
        }
        let packed = slice(&mut file, entry.at + 30 + number(&header, 26, 2)? + number(&header, 28, 2)?, entry.packed)?;
        let etag = |suffix: &str| format!("W/\"{:x}-{:08x}{suffix}\"", entry.size, entry.crc);
        if entry.deflated && gzip {
            // What is in the jar is what a gzip has inside: it is not compressed again.
            let mut bytes = vec![0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 0xff];
            bytes.extend(packed);
            bytes.extend(entry.crc.to_le_bytes());
            bytes.extend((entry.size as u32).to_le_bytes());
            return Ok(Served { bytes, gzipped: true, etag: etag("-gzip") });
        }
        let bytes = if entry.deflated { decompress_to_vec_with_limit(&packed, entry.size as usize).map_err(|e| wrong(e.to_string()))? } else { packed };
        Ok(Served { bytes, gzipped: false, etag: etag("") })
    }

    fn of_the_folder(&self, name: &str) -> Result<Option<Served>> {
        let Ok(path) = self.path.join(name).canonicalize() else { return Ok(None) };
        if !path.starts_with(&self.path) || !path.is_file() {
            return Ok(None);
        }
        let about = path.metadata()?;
        if about.len() > MAX_FILE {
            return Err(wrong("the file is too big"));
        }
        let changed = about.modified()?.duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_millis();
        Ok(Some(Served { bytes: std::fs::read(&path)?, gzipped: false, etag: format!("W/\"{:x}-{changed:x}\"", about.len()) }))
    }
}
