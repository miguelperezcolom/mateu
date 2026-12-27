//! The page and the files of a web renderer, from its jar and from its folder.

use mateu::http::{Http, HttpOptions, Request, Response};
use mateu::prelude::*;
use std::path::{Path, PathBuf};

#[ui("", app(title = "Hotels", default_color_scheme = "dark"))]
#[derive(Default)]
struct Shell {}

const TEMPLATE: &str = "<!doctype html><html><head><!-- AQUIFAVICON --><title>AQUIELTITULODELAPAGINA</title><!-- AQUIJS --><!-- HASTAAQUIJS --></head>\
    <body><!-- AQUIUI --><mateu-ui baseUrl=\"/demo\"></mateu-ui><!-- HASTAAQUIUI --></body></html>";
const SCRIPT: &str = "console.log('hello hello hello hello hello')";

fn folder(name: &str) -> PathBuf {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join(format!("renderer-{name}"));
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(&root).unwrap();
    root
}

fn crc32(bytes: &[u8]) -> u32 {
    !bytes.iter().fold(!0u32, |crc, b| (0..8).fold(crc ^ u32::from(*b), |c, _| if c & 1 == 1 { c >> 1 ^ 0xedb8_8320 } else { c >> 1 }))
}

/// A jar with these files, the scripts compressed.
fn jar(files: &[(&str, &[u8])]) -> Vec<u8> {
    let (mut out, mut directory) = (vec![], vec![]);
    for (name, bytes) in files {
        let deflated = name.ends_with(".js");
        let packed = if deflated { miniz_oxide::deflate::compress_to_vec(bytes, 6) } else { bytes.to_vec() };
        let mut about = vec![20, 0, 0, 0, if deflated { 8 } else { 0 }, 0, 0, 0, 0, 0];
        about.extend(crc32(bytes).to_le_bytes());
        about.extend((packed.len() as u32).to_le_bytes());
        about.extend((bytes.len() as u32).to_le_bytes());
        about.extend((name.len() as u16).to_le_bytes());
        about.extend([0, 0]);
        let at = out.len() as u32;
        out.extend(b"PK\x03\x04");
        out.extend(&about);
        out.extend(name.as_bytes());
        out.extend(packed);
        directory.extend(b"PK\x01\x02\x14\x00");
        directory.extend(&about);
        directory.extend([0; 10]);
        directory.extend(at.to_le_bytes());
        directory.extend(name.as_bytes());
    }
    let (at, length) = (out.len() as u32, directory.len() as u32);
    out.extend(directory);
    out.extend(b"PK\x05\x06\0\0\0\0");
    out.extend((files.len() as u16).to_le_bytes().repeat(2));
    out.extend(length.to_le_bytes());
    out.extend(at.to_le_bytes());
    out.extend([0, 0]);
    out
}

fn both(name: &str) -> [PathBuf; 2] {
    let root = folder(name);
    let files: [(&str, &[u8]); 4] = [
        ("static/_index.html", TEMPLATE.as_bytes()),
        ("static/assets/app.js", SCRIPT.as_bytes()),
        ("static/version_1/a.png", &[0xff, 0, 1]),
        ("META-INF/secret.txt", b"no"),
    ];
    std::fs::write(root.join("renderer.jar"), jar(&files)).unwrap();
    for (file, bytes) in files {
        let path = root.join(file);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, bytes).unwrap();
    }
    [root.join("renderer.jar"), root.join("static")]
}

fn http(ui: Option<&Path>, base: &str) -> Http {
    let options = HttpOptions { ui: ui.map(PathBuf::from), base_url: base.into(), ..HttpOptions::default() };
    Http::new(Mateu::new().page::<Shell>().log(|_| {}).http(options).build().unwrap())
}

async fn get(http: &Http, path: &str, headers: &[(&str, &str)]) -> Response {
    let headers = headers.iter().map(|(n, v)| (n.to_string(), v.to_string())).collect();
    http.answer(Request { method: "GET".into(), path: path.into(), headers, ..Request::default() }).await
}

fn header<'r>(response: &'r Response, name: &str) -> Option<&'r str> {
    response.headers.iter().find(|(n, _)| n.eq_ignore_ascii_case(name)).map(|(_, v)| v.as_str())
}

#[tokio::test]
async fn the_page_is_the_applications() {
    for ui in both("page") {
        let http = http(Some(&ui), "/admin");
        for path in ["/admin", "/admin/", "/admin/bookings/7?x=1"] {
            let page = get(&http, path, &[("Accept", "text/html,*/*")]).await;
            assert_eq!((page.status, header(&page, "cache-control")), (200, Some("no-cache")), "{path}");
            let html = page.text();
            assert!(html.contains("<title>Hotels</title>") && html.contains(r#"<mateu-ui baseUrl="/admin" pathPrefix="/admin""#), "{html}");
            assert!(html.contains(r#"<head><meta name="mateu-color-scheme" content="dark">"#) && !html.contains("AQUI") && !html.contains("/demo"), "{html}");
        }
        for (path, accept) in [
            ("/other", "text/html"),
            ("/administration", "text/html"),
            ("/admin/data", "application/json"),
            ("/index.html", "text/html"),
            ("/mateu/x", "text/html"),
        ] {
            assert_eq!(get(&http, path, &[("Accept", accept)]).await.status, 404, "{path}");
        }
    }
}

#[tokio::test]
async fn its_files_are_served_as_they_are() {
    for ui in both("files") {
        let http = http(Some(&ui), "");
        let script = get(&http, "/assets/app.js?v=1", &[]).await;
        assert_eq!((script.status, script.text(), header(&script, "content-type")), (200, SCRIPT, Some("text/javascript")));
        assert_eq!(header(&script, "cache-control"), Some("no-cache"));
        let again = get(&http, "/assets/app.js", &[("If-None-Match", header(&script, "etag").unwrap())]).await;
        assert_eq!((again.status, again.body.len()), (304, 0));
        let image = get(&http, "/version_1/a.png", &[]).await;
        assert_eq!((&image.body[..], header(&image, "content-type")), (&[0xff, 0, 1][..], Some("image/png")));
        assert!(header(&image, "cache-control").unwrap().contains("immutable"));
        let packed = get(&http, "/assets/app.js", &[("Accept-Encoding", "br, gzip;q=0.8")]).await;
        if header(&packed, "content-encoding") == Some("gzip") {
            let inside = &packed.body[10..packed.body.len() - 8];
            assert_eq!(miniz_oxide::inflate::decompress_to_vec(inside).unwrap(), SCRIPT.as_bytes());
        } else {
            assert_eq!(packed.text(), SCRIPT);
        }
    }
}

#[tokio::test]
async fn nothing_outside_the_renderer_is_served() {
    for ui in both("outside") {
        #[cfg(unix)]
        if ui.is_dir() {
            std::os::unix::fs::symlink("../../META-INF/secret.txt", ui.join("assets/link.txt")).unwrap();
        }
        let http = http(Some(&ui), "");
        for path in [
            "/../META-INF/secret.txt",
            "/assets/../../META-INF/secret.txt",
            "/%2e%2e/META-INF/secret.txt",
            "/..%2fMETA-INF/secret.txt",
            "//META-INF/secret.txt",
            "/META-INF/secret.txt",
            "/assets/link.txt",
            "/assets\\..\\..\\META-INF\\secret.txt",
            "/_index.html",
            "/assets/none.js",
            "/assets/.hidden.js",
        ] {
            let answer = get(&http, path, &[("Accept", "*/*")]).await;
            assert_eq!((answer.status, answer.text()), (404, ""), "{path}");
        }
    }
}

#[tokio::test]
async fn with_no_renderer_the_door_says_what_this_is() {
    let http = http(None, "/admin");
    let door = get(&http, "/admin", &[("Accept", "text/html")]).await;
    assert!(door.status == 404 && door.text().contains("MATEU_UI"));
    assert_eq!(get(&http, "/admin/x", &[("Accept", "text/html")]).await.text(), "");
}

#[test]
fn what_is_no_renderer_does_not_start() {
    let root = folder("wrong");
    let good = jar(&[("static/_index.html", TEMPLATE.as_bytes())]);
    let cut = [&good[..40], &good[good.len() - 30..]].concat();
    for (name, bytes) in [("empty.jar", &b""[..]), ("text.jar", &b"hello"[..]), ("cut.jar", &cut), ("other.jar", &jar(&[("a.txt", b"x")]))] {
        let at = root.join(name);
        std::fs::write(&at, bytes).unwrap();
        for ui in [at, root.clone(), root.join("nothing")] {
            let options = HttpOptions { ui: Some(ui.clone()), ..HttpOptions::default() };
            assert!(Mateu::new().http(options).build().is_err(), "{}", ui.display());
        }
    }
}
