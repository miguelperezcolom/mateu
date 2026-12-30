//! The web page of a renderer, made the one of this application, and what is said of its files.

/// Runs, once the page is there, the scripts the renderer left for later; the same text in every backend.
const DEFERRED_BOOT: &str = include_str!("deferred-boot.html");
const FAVICON: &str = r#"<link rel="icon" type="image/svg+xml" href="/assets/mateu-icon.svg" />"#;
const FAVICON_MARK: &str = "<!-- AQUIFAVICON -->";
const TITLE_MARK: &str = "AQUIELTITULODELAPAGINA";
const ROOT: (&str, &str) = ("<!-- AQUIUI -->", "<!-- HASTAAQUIUI -->");
const MARKS: [&str; 5] = [ROOT.0, ROOT.1, "<!-- AQUIKEYCLOAK -->", "<!-- AQUIJS -->", "<!-- HASTAAQUIJS -->"];

pub const HTML: &str = "text/html; charset=utf-8";
pub const REVALIDATE: &str = "no-cache";
const IMMUTABLE: &str = "max-age=31536000, public, immutable";

pub fn escaped(text: &str) -> String {
    text.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;")
}

/// The page of an application at `base`: `""` or `/admin`.
pub fn rendered(template: &str, base: &str, title: &str, scheme: Option<&str>) -> String {
    let mut html = template.replace(FAVICON_MARK, FAVICON).replace(TITLE_MARK, &escaped(title));
    if let (Some(start), Some(end)) = (html.find(ROOT.0), html.find(ROOT.1))
        && start < end
    {
        let at = escaped(base);
        let root = format!(r#"<mateu-ui baseUrl="{at}" pathPrefix="{at}" style="width:100%;height:100vh;"></mateu-ui>{DEFERRED_BOOT}"#);
        html.replace_range(start..end, &root);
    }
    let mut html = MARKS.iter().fold(html, |html, mark| html.replace(mark, ""));
    if let (Some(scheme), Some(at)) = (scheme, html.find("<head>")) {
        html.insert_str(at + "<head>".len(), &format!(r#"<meta name="mateu-color-scheme" content="{}">"#, escaped(scheme)));
    }
    html
}

/// The page, with where it follows the changes of the application while it is being written.
pub fn followed(html: String, events: &str) -> String {
    html.replacen("</head>", &format!(r#"<meta name="mateu-dev" content="{}"></head>"#, escaped(events)), 1)
}

/// What a browser gets from a server with no renderer.
pub fn hint(base: &str) -> String {
    format!(
        "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\
         <title>Mateu API</title></head>\
         <body style=\"font-family:system-ui,sans-serif;max-width:42rem;margin:3rem auto;padding:0 1rem;line-height:1.5\">\
         <h1>This server answers the Mateu API</h1>\
         <p>It answers <code>POST {}/mateu/v3/sync/{{route}}</code>, which every Mateu renderer (web, mobile, IDE) can render, but no web page.</p>\
         <p>To open the app in this browser, set <code>MATEU_UI</code> to the <code>io.mateu:mateu-vaadin</code> jar (or the one of another web \
         renderer), or to its <code>static/</code> folder, and restart; or say it in the code with <code>HttpOptions::ui</code>.</p></body></html>",
        escaped(base)
    )
}

fn extension(path: &str) -> String {
    let name = path.rsplit('/').next().unwrap_or_default();
    name.rsplit_once('.').map(|(_, e)| e.to_lowercase()).unwrap_or_default()
}

/// The type of a file, and whether it is worth compressing; `None` when its name is not the one of a file of a page.
pub fn asset(path: &str) -> Option<(&'static str, bool)> {
    Some(match extension(path).as_str() {
        "js" | "mjs" | "cjs" => ("text/javascript", true),
        "css" => ("text/css", true),
        "json" | "map" => ("application/json", true),
        "svg" => ("image/svg+xml", true),
        "html" | "htm" => (HTML, true),
        "txt" | "md" => ("text/plain; charset=utf-8", true),
        "xml" => ("application/xml", true),
        "wasm" => ("application/wasm", true),
        "webmanifest" => ("application/manifest+json", true),
        "woff2" => ("font/woff2", false),
        "woff" => ("font/woff", false),
        "ttf" => ("font/ttf", false),
        "png" => ("image/png", false),
        "jpg" | "jpeg" => ("image/jpeg", false),
        "gif" => ("image/gif", false),
        "webp" => ("image/webp", false),
        "avif" => ("image/avif", false),
        "ico" => ("image/x-icon", false),
        "otf" | "eot" | "mp4" | "webm" | "ogg" | "mp3" | "wav" | "pdf" | "zip" | "gz" | "br" | "bcmap" | "csv" | "yaml" | "yml" | "bmp" => {
            ("application/octet-stream", false)
        }
        _ => return None,
    })
}

/// How long a browser may keep a file: for ever when its address has the version, asking each time when it has not.
pub fn cache_control(path: &str) -> Option<&'static str> {
    let folder = path.trim_start_matches('/').split_once('/')?.0;
    if folder.starts_with("version_") {
        return Some(IMMUTABLE);
    }
    ["assets", "js", "myassets", "_redwood"].contains(&folder).then_some(REVALIDATE)
}

pub fn accepts_gzip(header: Option<&str>) -> bool {
    let wanted = |name: &str| {
        header.unwrap_or_default().split(',').map(|part| part.trim().to_lowercase().replace(' ', "")).find_map(|part| {
            let (coding, quality) = part.split_once(';').unwrap_or((&part, ""));
            let refused = quality.strip_prefix("q=").is_some_and(|q| !q.parse::<f64>().is_ok_and(|q| q > 0.0));
            (coding == name).then_some(!refused)
        })
    };
    wanted("gzip").or_else(|| wanted("*")).unwrap_or(false)
}

/// Whether the browser has this version of a file already.
pub fn has_it(if_none_match: Option<&str>, etag: &str) -> bool {
    let bare = |tag: &str| tag.trim().trim_start_matches("W/").to_string();
    if_none_match.is_some_and(|tags| tags.trim() == "*" || tags.split(',').any(|t| bare(t) == bare(etag)))
}
