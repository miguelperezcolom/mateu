//! While an application is being written: off unless it is asked for, and the open browsers know what changes.

use mateu::http::{Http, HttpOptions, Request};
use mateu::prelude::*;
use mateu::uploads::Chunks;
use mateu::{ActionError, Pending};
use serde_json::{Value, json};
use std::path::{Path, PathBuf};
use std::time::Duration;

struct Folder(PathBuf);
impl Folder {
    fn new(name: &str) -> Self {
        let folder = Self(std::env::temp_dir().join(format!("mateu-dev-{name}-{}", std::process::id())));
        std::fs::create_dir_all(folder.0.join("specs")).unwrap();
        folder.write("specs/routes.yaml", "routes:\n  - {route: hello, layout: hello.yaml}\n");
        folder.says("first");
        folder.write("_index.html", "<html><head><title>x</title></head><body></body></html>");
        folder
    }
    fn write(&self, name: &str, text: &str) {
        std::fs::write(self.0.join(name), text).unwrap();
    }
    fn says(&self, text: &str) {
        self.write("specs/hello.yaml", &format!("layout:\n  type: VerticalLayout\n  content:\n    - {{type: Text, text: {text}}}\n"));
    }
    fn http(&self, on: bool) -> Http {
        let options = HttpOptions { ui: Some(self.0.clone()), base_url: "/admin".into(), ..HttpOptions::default() };
        Http::new(Mateu::new().definitions(self.0.join("specs")).live_reload(on).http(options).log(|_| {}).build().unwrap())
    }
}
impl Drop for Folder {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(Path::new(&self.0));
    }
}

struct Nothing;
impl Chunks for Nothing {
    fn next(&mut self) -> Pending<'_, Option<Vec<u8>>> {
        Box::pin(async { Ok::<_, ActionError>(None) })
    }
}

fn to(method: &str, path: &str) -> Request {
    Request { method: method.into(), path: path.into(), ..Request::default() }
}
async fn drawn(http: &Http) -> String {
    let headers = vec![("Content-Type".to_string(), "application/json".to_string())];
    http.answer(Request { headers, body: json!({"route": "/hello"}).to_string().into(), ..to("POST", "/admin/mateu/v3/sync/hello") }).await.text().into()
}
async fn next(stream: &mut Box<dyn Chunks>) -> Value {
    let piece = tokio::time::timeout(Duration::from_secs(10), stream.next()).await.unwrap().unwrap().unwrap();
    serde_json::from_str(String::from_utf8(piece).unwrap().trim().strip_prefix("data: ").unwrap()).unwrap()
}

#[tokio::test]
async fn nobody_follows_an_application_in_production() {
    let folder = Folder::new("off");
    let http = folder.http(false);
    for (method, path) in [("GET", "/admin/mateu/dev/events"), ("POST", "/admin/mateu/dev/reload"), ("GET", "/mateu/dev/events")] {
        assert_eq!(http.answer(to(method, path)).await.status, 404, "{path}");
    }
    assert!(!http.answer(to("GET", "/admin")).await.text().contains("mateu-dev"));
}

#[tokio::test]
async fn a_change_is_drawn_and_said() {
    let folder = Folder::new("on");
    let http = folder.http(true);
    assert!(http.answer(to("GET", "/admin")).await.text().contains(r#"<meta name="mateu-dev" content="/admin/mateu/dev/events"></head>"#));
    assert!(drawn(&http).await.contains("first"));
    let (response, stream) = http.exchange(to("GET", "/admin/mateu/dev/events"), &mut Nothing).await;
    let mut stream = stream.unwrap();
    assert!(response.headers.contains(&("Content-Type".into(), "text/event-stream".into())));
    let hello = next(&mut stream).await;
    assert!(hello["type"] == "hello" && hello["bootId"].is_string());
    folder.says("second version");
    assert_eq!(next(&mut stream).await, json!({"type": "specs-changed", "files": ["specs/ui/hello.yaml"], "scope": "page"}));
    assert!(drawn(&http).await.contains("second version"));
    // What cannot be read leaves what there was.
    folder.write("specs/routes.yaml", "routes: [");
    assert_eq!(next(&mut stream).await["scope"], "app");
    assert!(drawn(&http).await.contains("second version"));
    assert_eq!(http.answer(to("POST", "/admin/mateu/dev/reload?scope=app")).await.status, 204);
    assert_eq!(next(&mut stream).await, json!({"type": "reload", "scope": "app"}));
}
