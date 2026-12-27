//! A form that fills a page template: each slot of the template becomes ordinary components, in a container whose id
//! says which slot it is, and what is the template's own goes with the form.

use crate::component::Json;
use crate::core::build::said;
use serde_json::{Value, json};

/// The kind of page a template is, and whether it draws the header of the form itself.
fn known(template: &str) -> Option<(&'static str, bool)> {
    Some(match template {
        "CollectionDetailPage" => ("collection", false),
        "DataManagementPage" => ("collection", true),
        "DashboardLandingPage" => ("dashboard", false),
        "WelcomePage" | "HeroSearchPage" | "MessagePage" => ("landing", true),
        "ItemOverviewPage" | "GeneralOverviewPage" | "FoldoutPage" => ("detail", false),
        "MultimediaContentPage" => ("detail", true),
        "GuidedProcessPage" => ("process", false),
        "AdvancedCreateEditPage" => ("form", false),
        _ => return None,
    })
}

/// The kind of page a definition is, by what it is made of.
pub fn page_type(layout: &Value) -> &'static str {
    let of_template = layout["template"]["type"].as_str().filter(|_| layout["type"] == "Form").and_then(known);
    of_template.map_or(if layout["type"] == "Listing" { "collection" } else { "form" }, |(kind, _)| kind)
}

/// A list of components, or one of them.
fn nodes(value: &Value) -> Vec<Value> {
    match value {
        Value::Array(many) => many.clone(),
        Value::Object(_) => vec![value.clone()],
        _ => vec![],
    }
}

/// What a screen reader says of an image: what it says itself, else what the page is about.
fn alt<'v>(image: &'v Value, title: &'v Value) -> Option<&'v str> {
    said(image["alt"].as_str()).or(said(title.as_str()))
}

fn image(value: &Value, title: &Value) -> Value {
    if !value.is_object() {
        return Value::Null;
    }
    json!({"src": value["src"], "initials": value["initials"], "alt": alt(value, title)})
}

/// The form with its template laid out.
pub fn laid_out(mut form: Json) -> Json {
    let template = form.shift_remove("template").unwrap_or_default();
    let kind = template["type"].as_str().unwrap_or_default().to_string();
    let whole = Value::from(form.clone());
    let title = &whole["title"];
    let main = nodes(&whole["content"]);
    let Some((_, owns_header)) = known(&kind) else { return form };
    let content = match kind.as_str() {
        "ItemOverviewPage" => vec![item_overview(&template, main, title)],
        "WelcomePage" => banner("welcome", &template, main, &whole),
        "MultimediaContentPage" => banner("multimedia-banner", &template, main, &whole),
        "HeroSearchPage" => banner("hero-search", &template, main, &whole),
        "MessagePage" => vec![message(&template, main, &whole)],
        "DashboardLandingPage" => dashboard(&template, main),
        "GeneralOverviewPage" => vec![general_overview(&template, main)],
        "CollectionDetailPage" => vec![collection_detail(&template, main)],
        "FoldoutPage" => vec![foldout(&template, main)],
        "AdvancedCreateEditPage" => advanced_create_edit(&template, main),
        "GuidedProcessPage" => vec![guided_process(&template)],
        _ => vec![data_management(&template, main, &whole)],
    };
    let of_item = |name: &str| if kind == "ItemOverviewPage" { image(&template[name], title) } else { Value::Null };
    form.insert("content".into(), content.into());
    form.insert("templateValues".into(), json!({"type": kind, "avatar": of_item("avatar"), "photo": of_item("photo")}));
    if owns_header {
        form.insert("noHeader".into(), true.into());
        form.insert("toolbar".into(), json!([]));
    }
    form
}

const TONES: [&str; 9] = ["ocean", "pine", "lilac", "teal", "rose", "pebble", "slate", "plum", "sienna"];

fn tone(background: &Value) -> Option<String> {
    let name = background.as_str()?.trim();
    let tone = name.strip_prefix("dark-").unwrap_or(name).to_lowercase();
    TONES.contains(&tone.as_str()).then_some(tone)
}

fn slot(id: &str, content: Vec<Value>, style: Option<&str>) -> Value {
    json!({"type": "VerticalLayout", "id": id, "content": content, "spacing": false, "style": style})
}

fn stretched(content: Vec<Value>) -> Value {
    json!({"type": "VerticalLayout", "content": content, "fullWidth": true, "horizontalAlignment": "STRETCH", "spacing": true})
}

fn row(id: &str, content: Vec<Value>) -> Value {
    json!({"type": "HorizontalLayout", "id": id, "wrap": true, "spacing": true, "content": content})
}

fn banner(id: &str, template: &Value, tiles: Vec<Value>, form: &Value) -> Vec<Value> {
    let hero = json!({
        "type": "HeroSection", "id": id, "centered": true, "style": "width: 100%; box-sizing: border-box; margin-bottom: 1rem",
        "content": nodes(&form["toolbar"]), "title": form["title"], "subtitle": form["subtitle"], "overline": form["overline"],
        "tone": tone(&template["backgroundColor"]),
    });
    [vec![hero], tiles].concat()
}

fn item_overview(template: &Value, main: Vec<Value>, title: &Value) -> Value {
    let (avatar, photo) = (&template["avatar"], &template["photo"]);
    let picture = |image: &Value, style: &str| json!({"type": "Image", "src": image["src"], "alt": alt(image, title), "style": style});
    let media = if said(avatar["src"].as_str()).is_some() {
        Some(picture(avatar, "width: 8rem; height: 8rem; border-radius: 50%; object-fit: cover"))
    } else if said(avatar["initials"].as_str()).is_some() {
        Some(json!({"type": "Avatar", "abbreviation": avatar["initials"], "style": "width: 8rem; height: 8rem"}))
    } else {
        said(photo["src"].as_str()).map(|_| picture(photo, "width: 100%; aspect-ratio: 4 / 3; object-fit: cover"))
    };
    let mut panel: Vec<Value> = media.into_iter().map(|m| slot("item-overview-media", vec![m], Some("width: 100%; align-items: center"))).collect();
    panel.push(slot("item-overview-body", nodes(&template["body"]), Some("width: 100%")));
    let footer = nodes(&template["footer"]);
    if !footer.is_empty() {
        panel.push(slot("item-overview-footer", footer, Some("width: 100%")));
    }
    let card = json!({
        "type": "Card", "id": "item-overview-panel", "content": slot("item-overview-panel-content", panel, Some("width: 100%")),
        "style": "flex: 0 0 22rem; max-width: 100%; position: sticky; top: 0; align-self: flex-start",
    });
    row("item-overview", vec![card, slot("item-overview-main", main, Some("flex: 1 1 24rem; min-width: min(24rem, 100%)"))])
}

fn dashboard(template: &Value, main: Vec<Value>) -> Vec<Value> {
    let (metrics, others): (Vec<_>, Vec<_>) = nodes(&template["kpi"]).into_iter().partition(|c| c["type"] == "MetricCard");
    let mut out = vec![];
    if !metrics.is_empty() {
        out.push(json!({"type": "Scoreboard", "id": "dashboard-kpi", "metrics": metrics}));
    }
    out.extend(others);
    out.push(json!({"type": "DashboardLayout", "id": "dashboard-panels", "items": main}));
    out
}

fn general_overview(template: &Value, main: Vec<Value>) -> Value {
    let info = nodes(&template["info"]);
    let mut columns = vec![slot("general-overview-main", main, Some("flex: 2 1 32rem; min-width: min(32rem, 100%)"))];
    if !info.is_empty() {
        columns.push(slot("general-overview-info", info, Some("flex: 1 1 16rem; min-width: min(16rem, 100%)")));
    }
    row("general-overview", columns)
}

fn collection_detail(template: &Value, detail: Vec<Value>) -> Value {
    let list = slot("collection-detail-list", nodes(&template["list"]), Some("flex: 0 0 24rem; max-width: 100%"));
    let (id, side) = if detail.is_empty() { ("collection-detail-no-selection", nodes(&template["noSelection"])) } else { ("collection-detail-detail", detail) };
    row("collection-detail", vec![list, slot(id, side, Some("flex: 1 1 24rem; min-width: min(24rem, 100%)"))])
}

fn foldout(template: &Value, content: Vec<Value>) -> Value {
    let panel = |(i, c): (usize, Value)| {
        if c["type"] == "FoldoutPanel" { c } else { json!({"type": "FoldoutPanel", "id": format!("panel{i}"), "open": true, "content": c}) }
    };
    let mut out = json!({
        "type": "FoldoutLayout", "id": "foldout", "overview": slot("foldout-overview", nodes(&template["overview"]), Some("width: 100%")),
        "panels": content.into_iter().enumerate().map(panel).collect::<Vec<_>>(),
    });
    if !template["orientation"].is_null() {
        out["orientation"] = template["orientation"].clone();
    }
    out
}

fn advanced_create_edit(template: &Value, main: Vec<Value>) -> Vec<Value> {
    let detail = nodes(&template["detail"]);
    if detail.is_empty() {
        return main;
    }
    let region = |name: &str, content: Vec<Value>| {
        let mut out = stretched(content);
        out["slot"] = name.into();
        out
    };
    vec![json!({
        "type": "ResponsiveGrid", "id": "advanced-create-edit", "gridTemplateColumns": "1fr 22rem", "stackBelow": "48rem",
        "gridTemplateAreas": "\"main aside\"", "stickyAreas": [], "reorderable": false, "content": [region("main", main), region("aside", detail)],
    })]
}

fn guided_process(template: &Value) -> Value {
    let step = |(i, s): (usize, &Value)| json!({"type": "Tab", "label": s["title"], "active": i == 0, "content": stretched(nodes(&s["content"]))});
    let steps = template["steps"].as_array().into_iter().flatten().enumerate().map(step);
    json!({"type": "TabLayout", "id": "guided-process", "tabs": steps.collect::<Vec<_>>()})
}

fn docked(panel: &Value, style: &str) -> Value {
    let title = json!({"type": "Text", "text": panel["title"], "size": "m", "noMargins": true, "style": "font-weight: 600; flex: 1;"});
    let heading = json!({"type": "HorizontalLayout", "style": "align-items: center; width: 100%;", "spacing": false, "content": [title]});
    let content = [vec![heading], nodes(&panel["content"])].concat();
    json!({"type": "VerticalLayout", "id": panel["id"], "cssClasses": "mateu-docked-panel", "style": style, "spacing": false, "content": content})
}

fn data_management(template: &Value, main: Vec<Value>, form: &Value) -> Value {
    let mut page = vec![];
    if let Some(title) = said(form["title"].as_str()) {
        page.push(json!({"type": "Text", "id": "data-management-title", "text": title, "size": "xl", "noMargins": true, "style": "font-weight: 600;"}));
    }
    let buttons = nodes(&form["toolbar"]);
    page.push(json!({"type": "HorizontalLayout", "id": "data-management-toolbar", "spacing": true, "style": "align-items: center;", "content": buttons}));
    let size = |panel: &Value, default: &str| plain_length(&panel["size"]).unwrap_or(default.into());
    let (end, bottom) = (&template["end"], &template["bottom"]);
    let mut view = stretched(main);
    if end["open"] == true {
        let beside = docked(end, "border-left: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.1)); padding-left: var(--lumo-space-m, 1rem);");
        view = json!({
            "type": "ResponsiveGrid", "id": "data-management-body", "gridTemplateColumns": format!("1fr {}", size(end, "22rem")), "stackBelow": "48rem",
            "content": [view, beside],
        });
    }
    page.push(view);
    if bottom["open"] == true {
        let line = "border-top: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.1)); padding-top: var(--lumo-space-s, .5rem);";
        page.push(docked(bottom, &format!("{line} max-height: {}; overflow: auto;", size(bottom, "16rem"))));
    }
    json!({"type": "VerticalLayout", "id": "data-management", "fullWidth": true, "spacing": true, "horizontalAlignment": "STRETCH", "content": page})
}

/// A length and nothing else: it goes in a style.
fn plain_length(value: &Value) -> Option<String> {
    let text = value.as_str()?.trim();
    let number = ["px", "rem", "em", "ch", "vw", "vh", "%"].iter().find_map(|unit| text.strip_suffix(unit))?;
    (number.parse::<f64>().is_ok_and(f64::is_finite) && number.starts_with(|c: char| c.is_ascii_digit())).then(|| text.into())
}

/// An address that cannot end the `url("…")` it goes in.
fn plain_image(value: &Value) -> Option<&str> {
    let safe = |c: char| c.is_ascii_alphanumeric() || c.is_ascii_whitespace() || "_/.:%~?&=#+,@-".contains(c);
    said(value.as_str()).map(str::trim).filter(|i| i.chars().all(safe))
}

fn message(template: &Value, body: Vec<Value>, form: &Value) -> Value {
    let mut card = vec![];
    for (id, name, container) in [("message-overline", "overline", "p"), ("message-title", "title", "h1"), ("message-subtitle", "subtitle", "p")] {
        if let Some(text) = said(form[name].as_str()) {
            card.push(json!({"type": "Text", "id": id, "text": text, "container": container, "noMargins": true, "cssClasses": format!("mateu-{id}")}));
        }
    }
    card.push(json!({"type": "VerticalLayout", "id": "message-body", "cssClasses": "mateu-message-body", "spacing": true, "content": body}));
    for (id, content) in [("message-actions", nodes(&form["toolbar"])), ("message-footer", nodes(&template["footer"]))] {
        if !content.is_empty() {
            card.push(json!({"type": "HorizontalLayout", "id": id, "cssClasses": format!("mateu-{id}"), "spacing": true, "wrap": true, "content": content}));
        }
    }
    let mut style = vec![];
    if let Some(image) = plain_image(&template["image"]) {
        style.push(format!("--mateu-message-page-image: url(\"{image}\");"));
    }
    if let Some(width) = plain_length(&template["width"]) {
        style.push(format!("--mateu-message-card-width: {width};"));
    }
    let content = json!({"type": "VerticalLayout", "id": "message-card-content", "cssClasses": "mateu-message-card-content", "spacing": true, "content": card});
    let tone = tone(&template["background"]).map(|t| format!(" mateu-message-page--{t}")).unwrap_or_default();
    json!({
        "type": "VerticalLayout", "id": "message-page", "spacing": false, "cssClasses": format!("mateu-message-page{tone}"),
        "style": said(Some(&style.join(" "))),
        "content": [{"type": "Card", "id": "message-card", "cssClasses": "mateu-message-card", "content": content}],
    })
}
