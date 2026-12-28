use mateu::{Identity, Mateu, MateuBuilder, RequestContext};
use serde_json::{Value, json};
use std::cell::RefCell;
use std::path::PathBuf;
use std::sync::atomic::{AtomicUsize, Ordering};

// Each test has a thread of its own.
thread_local!(static DID: RefCell<Vec<String>> = RefCell::default());

/// Notes something the application did.
pub fn did(what: impl Into<String>) {
    DID.with_borrow_mut(|d| d.push(what.into()));
}

/// What it did since the last time.
pub fn done() -> Vec<String> {
    DID.take()
}

pub fn table(name: &str) -> Value {
    let path = format!("{}/../../../conformance/{name}.json", env!("CARGO_MANIFEST_DIR"));
    serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap()
}

pub fn list(value: &Value) -> &[Value] {
    value.as_array().unwrap_or_else(|| panic!("not a list: {value}"))
}

/// A folder with these files.
pub fn folder<N: AsRef<str>, T: AsRef<str>>(files: impl IntoIterator<Item = (N, T)>) -> PathBuf {
    static LAST: AtomicUsize = AtomicUsize::new(0);
    let root = PathBuf::from(env!("CARGO_TARGET_TMPDIR")).join(format!("corpora-{}-{}", std::process::id(), LAST.fetch_add(1, Ordering::Relaxed)));
    std::fs::create_dir_all(&root).unwrap();
    for (name, text) in files {
        let path = root.join(name.as_ref());
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text.as_ref()).unwrap();
    }
    root
}

/// The application, with its routes in these files.
pub fn with_files<N: AsRef<str>, T: AsRef<str>>(builder: MateuBuilder, files: impl IntoIterator<Item = (N, T)>) -> Result<Mateu, mateu::BuildError> {
    let folder = folder(files);
    let built = builder.definitions(&folder).secret("s3cret").log(|_| {}).build();
    std::fs::remove_dir_all(folder).unwrap();
    built
}

/// `None`: refused. `role` is also the name of the caller; empty for nobody.
pub async fn ask(mateu: &Mateu, role: &str, body: Value) -> Option<Value> {
    let identity = (!role.is_empty()).then(|| Identity::named(role).roles([role]));
    mateu.answer(&body, &RequestContext { identity, ..RequestContext::default() }).await.ok()
}

/// Every part of an answer whose `key` is `value`.
pub fn all<'v>(tree: &'v Value, key: &str, value: &str) -> Vec<&'v Value> {
    let mut out = if tree[key] == value { vec![tree] } else { vec![] };
    match tree {
        Value::Array(items) => out.extend(items.iter().flat_map(|v| all(v, key, value))),
        Value::Object(members) => out.extend(members.values().flat_map(|v| all(v, key, value))),
        _ => {}
    }
    out
}

/// The island of a list in an answer: where to ask it, and the state its page gave it.
pub fn island(answer: &Value, list: &str) -> Option<(String, Value)> {
    let found = all(answer, "serverSideType", list).into_iter().find(|n| n["type"] == "ServerSide" && n["initialData"].is_object())?;
    Some((found["route"].as_str()?.into(), found["initialData"].clone()))
}

/// What an answer comes to, for a message.
pub fn brief(answer: &Option<Value>) -> String {
    answer.as_ref().map_or("refused".into(), |a| a.to_string().chars().take(500).collect())
}

/// `value` with what is in `more`, over it.
pub fn extended(value: &Value, more: &Value) -> Value {
    let mut out = value.as_object().cloned().unwrap_or_default();
    out.extend(more.as_object().cloned().unwrap_or_default());
    json!(out)
}
