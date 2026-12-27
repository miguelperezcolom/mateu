//! The header of a form written in YAML: its short names, as the wire has them.

use crate::component::Json;
use crate::core::build::said;
use crate::core::way::text_of;
use serde_json::{Value, json};

fn objects(value: &Value) -> impl Iterator<Item = &Value> {
    value.as_array().into_iter().flatten().filter(|v| v.is_object())
}

pub fn expanded(form: &mut Json) {
    for name in ["overline", "titlePlaceholder", "timestamp"] {
        if form.get(name).is_some_and(|v| said(v.as_str()).is_none()) {
            form.remove(name);
        }
    }
    if let Some(badges) = form.get_mut("badges") {
        *badges = objects(badges)
            .map(|chip| json!({"type": "Badge", "text": chip["label"], "color": said(chip["color"].as_str()).unwrap_or("normal"), "primary": false, "small": false, "pill": false}))
            .collect();
    }
    if let Some(facts) = form.get_mut("kpis") {
        *facts = objects(facts).map(|fact| json!({"type": "KPIDto", "title": fact["label"], "text": fact["value"]})).collect();
    }
    if let Some(switcher) = form.shift_remove("recordSwitcher").filter(Value::is_object) {
        form.insert("switcher".into(), record_switcher(&switcher));
    }
    if let Some(banners) = form.get_mut("banners") {
        let banner = |b: &Value| {
            let seconds = if b["timeoutSeconds"].is_number() { &b["timeoutSeconds"] } else { &json!(0) };
            json!({
                "theme": b["theme"].as_str().map_or("NONE".into(), str::to_uppercase), "hasIcon": false, "hasCloseButton": b["closeable"] == true,
                "title": b["title"], "description": b["description"], "timeoutSeconds": seconds,
            })
        };
        *banners = objects(banners).map(banner).collect();
    }
    if let Some(buttons) = form.get_mut("fabs") {
        let mut sorted: Vec<&Value> = objects(buttons).collect();
        sorted.sort_by(|a, b| a["order"].as_f64().unwrap_or(0.0).total_cmp(&b["order"].as_f64().unwrap_or(0.0)));
        let fab = |f: &&Value| {
            let style = said(f["buttonStyle"].as_str()).unwrap_or("primary");
            json!({"id": f["actionId"], "label": f["label"], "icon": f["icon"], "actionId": f["actionId"], "buttonStyle": style})
        };
        *buttons = sorted.iter().map(fab).collect();
    }
    for name in ["kpis", "fabs"] {
        if form.get(name).and_then(Value::as_array).is_some_and(Vec::is_empty) {
            form.remove(name);
        }
    }
    if let Some(avatar) = form.get_mut("avatar").filter(|a| a.is_object()) {
        avatar["style"] = format!("{};width: 4rem;height: 4rem;", avatar["style"].as_str().unwrap_or_default()).into();
    }
}

fn record_switcher(from: &Value) -> Value {
    let options: Vec<_> = objects(&from["options"]).map(|o| json!({"value": o["value"], "label": o["label"], "description": o["description"]})).collect();
    json!({
        "options": options, "value": (!from["value"].is_null()).then(|| text_of(&from["value"])),
        "type": if from["type"] == "context" { "context" } else { "object" }, "label": from["label"], "searchable": from["searchable"] == true,
        "disabled": from["disabled"] == true, "actionId": said(from["actionId"].as_str()).unwrap_or("_switchRecord"),
        "optionsSource": from["optionsSource"], "route": said(from["route"].as_str()),
    })
}
