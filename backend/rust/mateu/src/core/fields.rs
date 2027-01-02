//! One field: what it is on the wire.

use super::access;
use super::build::{Node, obj, on, said};
use super::drawing::{Drawing, RecordMode, is_technical_id};
use super::naming::{action_id, humanize, humanize_constant, source_name};
use super::rows;
use crate::Model;
use crate::component::Json;
use crate::definitions::for_the_client;
use crate::meta::{Choice, FieldMeta, Kind, TypeMeta};
use crate::row_actions::is_row_action;
use serde_json::{Value, json};

pub const NESTED_ACTION: &str = "nested-form-action-";
const RADIO_MAX_OPTIONS: usize = 4;

pub fn choices(kind: &Kind) -> &'static [Choice] {
    match kind {
        Kind::Choice(choices) => choices,
        Kind::List(of) => match **of {
            Kind::Choice(choices) => choices,
            _ => &[],
        },
        _ => &[],
    }
}

fn data_type(field: &FieldMeta, plain: bool) -> &'static str {
    match field.kind {
        Kind::List(_) => "array",
        Kind::Bool => "bool",
        Kind::Integer => "integer",
        Kind::Number if field.money && plain => "money",
        Kind::Number => "number",
        Kind::Date => "date",
        Kind::DateTime => "dateTime",
        Kind::Time => "time",
        _ => "string",
    }
}

/// The type of a column of a list.
pub fn column_data_type(kind: &Kind) -> &'static str {
    match kind {
        Kind::Bool => "bool",
        Kind::Integer => "integer",
        Kind::Number => "number",
        Kind::DateTime => "dateTime",
        Kind::Date => "date",
        Kind::Time => "time",
        Kind::Bar => "bar",
        Kind::ColumnAction => "action",
        Kind::ColumnActionGroup => "actionGroup",
        _ => "string",
    }
}

pub fn stereotype(field: &FieldMeta, owner: Option<&TypeMeta>) -> String {
    let plain = field.plain_text || owner.is_some_and(|o| o.plain_text);
    let few = choices(&field.kind).len() <= RADIO_MAX_OPTIONS;
    if let Some(declared) = &field.stereotype {
        return declared.clone();
    }
    match &field.kind {
        _ if field.bulleted_list => "bulletedList",
        _ if field.multilingual.is_some() => "multilingual",
        _ if field.signature => "signature",
        _ if field.photo_capture => "camera",
        _ if field.file_upload.is_some() => "fileUpload",
        _ if field.tree_select.is_some() => "treeSelect",
        _ if field.password => "password",
        _ if field.money && !plain => "money",
        _ if field.money => "plainText",
        _ if field.rest_options.is_some() => "select",
        _ if field.lookup => "combobox",
        _ if field.searchable => "searchable",
        Kind::List(of) if matches!(**of, Kind::Choice(_)) => "multiSelect",
        _ if field.slider_min.is_some() || field.slider_max.is_some() => "slider",
        _ if plain => "plainText",
        Kind::Choice(_) if field.use_radio_buttons || (owner.is_some_and(|o| o.auto_layout) && few) => "radio",
        Kind::Choice(_) => "select",
        _ if field.multiline => "textarea",
        _ => "regular",
    }
    .into()
}

fn state_expression(id: &str) -> String {
    if id.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '$') { format!("${{state.{id}}}") } else { format!("${{state['{id}']}}") }
}

pub fn tones(field: &FieldMeta) -> Option<Value> {
    let status = field.status.as_ref()?;
    let tone = |kind: &str| match kind.to_uppercase().as_str() {
        "SUCCESS" => "success",
        "WARNING" => "warning",
        "DANGER" => "danger",
        "INFO" => "info",
        _ => "neutral",
    };
    let mut out = Json::new();
    for choice in choices(&field.kind) {
        out.insert(choice.value.into(), tone(status.default.as_deref().unwrap_or("NONE")).into());
    }
    for (value, kind) in &status.mappings {
        out.insert(value.clone(), tone(kind).into());
    }
    Some(out.into())
}

impl Drawing<'_> {
    pub fn label(&self, page: Option<&dyn Model>, field: &FieldMeta) -> String {
        match page.and_then(|p| p.hooks().label_of(field.id)) {
            Some(own) if !own.is_empty() => own,
            _ => self.t(&field.label.clone().unwrap_or_else(|| humanize(field.id))),
        }
    }

    /// The values a field offers: the page's own, else those of its enum.
    pub fn options(&self, field: &FieldMeta, page: Option<&dyn Model>) -> Vec<Value> {
        // By the name the screen has, else by the name the code has.
        let supplied = page.map(|p| {
            let shown = p.hooks().options(field.id);
            let written = source_name(field.id);
            if shown.is_empty() && written != field.id { p.hooks().options(&written) } else { shown }
        });
        let supplied = supplied.unwrap_or_default();
        if !supplied.is_empty() {
            return supplied.into_iter().filter_map(|o| serde_json::to_value(o).ok()).map(labelled).collect();
        }
        let named = |c: &Choice| json!({"value": c.value, "label": self.t(&c.label.map_or_else(|| humanize_constant(c.value), String::from))});
        choices(&field.kind).iter().map(named).collect()
    }

    pub fn read_only(&self, page: &dyn Model, field: &FieldMeta, read_only: bool) -> bool {
        read_only
            || field.read_only
            || field.generated_value
            || (field.editable_only_when_creating && self.mode != Some(RecordMode::New))
            || (self.mode == Some(RecordMode::Edit) && is_technical_id(field))
            || page.hooks().is_read_only(field.id)
            || !access::left_open(self.who(), page.meta(), field)
    }

    pub fn map_fields(&self, fields: &[&FieldMeta], page: &dyn Model, read_only: bool) -> Vec<Value> {
        let mut out = vec![];
        for field in fields.iter().filter(|f| !page.hooks().is_hidden(f.id)) {
            if field.separator_before {
                out.push(Node::new("Separator", json!({"attributes": {"data-colspan": "2"}})).done());
            }
            out.extend(self.map_field(field, page, read_only));
        }
        out
    }

    /// The text of a slot. Nothing when neither the host nor the fallback says any: the slot is not painted.
    pub(crate) fn content_slot(&self, key: &str, fallback: Option<&str>) -> Option<Node> {
        let text = self.mateu.0.slot_text.as_ref().and_then(|resolve| resolve(key, self.request)).or_else(|| self.opt_t(said(fallback)));
        let text = text.filter(|t| !t.trim().is_empty())?;
        let id: String = key.chars().map(|c| if c.is_ascii_alphanumeric() { c } else { '_' }).collect();
        Some(Node::new("Text", json!({"text": text, "container": "div"})).id(&format!("slot_{id}")))
    }

    /// Nothing for a component that is not there.
    pub fn map_field(&self, field: &FieldMeta, page: &dyn Model, read_only: bool) -> Option<Value> {
        let id = format!("{}{}", self.prefix, field.id);
        if let Some(slot) = &field.content_slot {
            return self.content_slot(&slot.key, slot.fallback.as_deref()).map(|text| text.style("width: 100%;").done());
        }
        if field.embedded_list().is_some() {
            return self.island_of_list(field, page, &[]);
        }
        if field.row().is_some() {
            return Some(self.map_grid_field(field, page, read_only));
        }
        if field.nested().is_some() {
            return Some(self.map_nested_form(field, page, read_only));
        }
        if matches!(field.kind, Kind::Component) {
            let content = self.map_component(page.field(field.id)?.component()?);
            return Some(
                Node::new("CustomField", json!({"label": self.label(Some(page), field), "content": content, "colspan": field.colspan.unwrap_or(1)}))
                    .set("style", component_field_style(field, page).as_deref())
                    // The field's name when a rule of the view can hide it, which is what the rule says.
                    .id(if field.hidden_when().is_some() { field.id } else { "fieldId" })
                    .done(),
            );
        }
        if let Some(text) = &field.text_field {
            let props = json!({
                "text": state_expression(&id), "container": text.container.as_deref().unwrap_or("p"),
                "size": text.size.as_deref().unwrap_or("m"), "noMargins": on(text.no_margins),
            });
            return Some(Node::new("Text", props).id(&id).done());
        }
        if let Some(notice) = &field.notice {
            let props = json!({
                "text": state_expression(&id), "theme": notice.theme.as_deref().unwrap_or("info"), "icon": notice.icon, "slim": notice.slim,
                "fullWidth": notice.full_width, "actionLabel": self.opt_t(said(notice.action_label.as_deref())), "actionId": notice.action_id,
            });
            return Some(Node::new("Notice", props).done());
        }
        let hooks = page.hooks();
        let owner = page.meta();
        let read_only = self.read_only(page, field, read_only);
        let plain = field.plain_text || owner.plain_text;
        let stereotype = hooks.stereotype_of(field.id).unwrap_or_else(|| stereotype(field, Some(owner)));
        let style = hooks.style_of(field.id).filter(|s| !s.is_empty()).or(field.field_style.clone());
        let is_status = read_only && field.status.is_some();
        let purpose = said(field.autocomplete.as_deref()).map(str::trim).or((stereotype == "email" && !read_only).then_some("email"));
        let props = json!({
            "fieldId": id,
            "dataType": if is_status { "status" } else { data_type(field, plain) },
            "label": self.label(Some(page), field),
            "stereotype": stereotype,
            "required": on(field.required || hooks.is_required(field.id)),
            "readOnly": on(read_only),
            "multiline": on(field.multiline),
            "options": self.options(field, Some(page)),
            "treeLeavesOnly": field.tree_select.as_ref().and_then(|t| on(t.leaves_only)),
            "allowCustomValue": on(field.allow_custom_value),
            "stepButtonsVisible": on(matches!(field.kind, Kind::Integer)),
            "colspan": hooks.colspan_of(field.id).filter(|c| *c > 0).or(field.colspan).unwrap_or(1),
            "description": hooks.description_of(field.id).or_else(|| self.opt_t(field.help.as_deref())),
            "placeholder": self.opt_t(field.placeholder.as_deref()),
            "sliderMin": field.slider_min,
            "sliderMax": field.slider_max.unwrap_or(100),
            "remoteCoordinates": field.lookup.then(|| json!({"action": format!("search-{id}")})),
            "attributes": attributes(field),
            "optionsColumns": field.options_layout.unwrap_or(1),
            "style": style,
            "autocomplete": purpose,
            "fieldActions": self.field_buttons(field),
            "optionsSource": field.rest_options.as_ref().map(|o| for_the_client(o.call().wire("GET"))),
            "link": hooks.link_of(field.id).as_ref().or(field.link_to.as_ref()).map(|l| {
                json!({"href": l.href, "icon": l.icon, "title": self.t(&l.title), "target": l.target})
            }),
            "tones": is_status.then(|| tones(field)),
        });
        Some(Node::new("FormField", props).id(&id).set("style", style).done())
    }

    fn field_buttons(&self, field: &FieldMeta) -> Option<Vec<Json>> {
        let nesting = if self.prefix.is_empty() { String::new() } else { format!("{NESTED_ACTION}{}", self.prefix) };
        let button = |a: &crate::meta::FieldAction| {
            obj(json!({
                "actionId": format!("{nesting}fieldaction-{}-{}", field.id, action_id(&a.method)),
                "label": a.label.as_deref().map_or_else(|| humanize(&a.method), |l| self.t(l)),
                "icon": said(a.icon.as_deref()),
            }))
        };
        (!field.field_action.is_empty()).then(|| field.field_action.iter().map(button).collect())
    }

    /// A list of structs: its columns, and how its rows are edited.
    fn map_grid_field(&self, field: &FieldMeta, page: &dyn Model, read_only: bool) -> Value {
        let Some(row) = field.row() else { return Value::Null };
        let read_only = self.read_only(page, field, read_only);
        let id = format!("{}{}", self.prefix, field.id);
        let in_place = !read_only && rows::edited_in_place(self, field);
        let mut columns: Vec<Value> = row
            .fields
            .iter()
            .filter(|c| self.visible(c) && !c.always_hidden() && !matches!(c.kind, Kind::List(_)))
            .map(|c| self.grid_column(c, page, in_place))
            .collect();
        if !read_only && !in_place {
            let props = json!({
                "id": "_select", "label": "", "dataType": "string", "stereotype": "button", "text": self.t("Edit"),
                "actionId": format!("{id}_select"), "width": "3rem",
            });
            columns.push(Node::new("GridColumn", props).id("_select").done());
        }
        let selection = field.on_row_selected.as_ref();
        let on_selection = match selection {
            Some(s) if self.prefix.is_empty() => Some(action_id(&s.method)),
            Some(s) => Some(format!("{NESTED_ACTION}{}{}", self.prefix, action_id(&s.method))),
            None if read_only => None,
            None => Some(format!("{id}_selected")),
        };
        let checks = if in_place { self.row_validations(row) } else { vec![] };
        let detail = field.detail_form.clone().unwrap_or_default();
        let detail_path = row.fields.iter().find(|c| c.details).map(|c| c.id);
        let style = "min-width: 10rem; width: 100%;";
        let props = json!({
            "fieldId": id,
            "dataType": "array",
            "label": self.label(Some(page), field),
            "stereotype": "grid",
            "readOnly": on(read_only),
            "columns": columns,
            "itemIdPath": "_rowNumber",
            "inlineEditing": on(in_place),
            "rowsNotCreatable": on(!read_only && field.not_creatable),
            "rowsNotDeletable": on(!read_only && field.not_deletable),
            "attributes": (!checks.is_empty()).then(|| json!([{"key": rows::VALIDATIONS, "value": checks}])),
            "colspan": field.colspan.unwrap_or(1),
            "style": style,
            "sliderMax": 0,
            "onItemSelectionActionId": on_selection,
            "rowSelectionShortcut": selection.and_then(|s| said(s.shortcut.as_deref())),
            "formPosition": detail.position.as_deref().unwrap_or("right"),
            "formStyle": detail.style,
            "formTheme": detail.theme,
            "formColumns": if detail.columns > 0 { detail.columns } else { self.form_columns(row) },
            "minHeightWhenDetailVisible": detail.min_height_when_detail_visible.as_deref().unwrap_or("16rem"),
            "detailPath": detail_path,
            "useButtonForDetail": detail_path.map(|_| true),
            "bulkActions": self.bulk_actions(field, page),
        });
        Node::new("FormField", props).id(&id).style(style).done()
    }

    fn grid_column(&self, column: &FieldMeta, page: &dyn Model, in_place: bool) -> Value {
        let editable = in_place && !is_row_action(&column.kind) && !(column.read_only || column.hidden_in_editor || column.generated_value);
        let own = if editable { page.hooks().options(column.id) } else { vec![] };
        let is_choice = !choices(&column.kind).is_empty();
        let options = (editable && (is_choice || !own.is_empty())).then(|| self.options(column, if own.is_empty() || is_choice { None } else { Some(page) }));
        let editor = match column.kind {
            _ if options.is_some() => "select",
            _ if column.lookup => "lookup",
            Kind::Bool => "boolean",
            Kind::Integer => "integer",
            Kind::Number => "number",
            Kind::Date => "date",
            Kind::DateTime => "datetime",
            _ => "text",
        };
        let primary = column.primary_column.as_ref();
        let data_type = column_data_type(&column.kind);
        let stereotype = column_stereotype(column).unwrap_or("regular");
        let align = match data_type {
            "integer" | "number" => Some("end"),
            _ if stereotype == "money" => Some("end"),
            "bool" => Some("center"),
            _ => None,
        };
        let props = json!({
            "id": column.id,
            "label": column.label.clone().unwrap_or_else(|| humanize(column.id)),
            "dataType": data_type,
            "aggregate": column.aggregate,
            "icons": column_icons(column),
            "toneWhen": column_tones(column),
            "editable": on(editable),
            "editorType": editable.then_some(editor),
            "editorOptions": options,
            "stereotype": stereotype,
            "captionPath": primary.and_then(|p| said(p.caption.as_deref())),
            "leadingPath": primary.and_then(|p| said(p.leading.as_deref())),
            "align": align,
            "autoWidth": true,
            "valueLabels": value_labels(&column.kind),
        });
        Node::new("GridColumn", props).id(column.id).done()
    }
}

pub fn column_stereotype(column: &FieldMeta) -> Option<&'static str> {
    if column.primary_column.is_some() { Some("primary") } else { column.money.then_some("money") }
}

pub fn value_labels(kind: &Kind) -> Option<Json> {
    match kind {
        Kind::Choice(choices) => Some(choices.iter().map(|c| (c.value.to_string(), humanize_constant(c.value).into())).collect()),
        _ => None,
    }
}

pub fn column_icons(column: &FieldMeta) -> Option<Json> {
    let icon = |i: &crate::meta::IconFor| {
        let spec = obj(json!({"icon": i.icon, "tone": said(i.tone.as_deref()), "label": said(i.label.as_deref())}));
        (i.value.clone(), Value::from(spec))
    };
    (!column.icon_for.is_empty()).then(|| column.icon_for.iter().map(icon).collect())
}

/// The style of the box of a component field: the component's own, as in Java, and what the field says of itself.
fn component_field_style(field: &FieldMeta, page: &dyn Model) -> Option<String> {
    let own = page.field(field.id).and_then(|f| f.component()).and_then(|c| c.style.clone());
    let said = page.hooks().style_of(field.id).filter(|s| !s.is_empty()).or_else(|| field.field_style.clone());
    let parts: Vec<String> = [own, said, field.div_style.clone()].into_iter().flatten().filter(|s| !s.is_empty()).collect();
    (!parts.is_empty()).then(|| parts.join(";"))
}

pub fn column_tones(column: &FieldMeta) -> Option<Vec<Value>> {
    (!column.tone_when.is_empty()).then(|| column.tone_when.iter().map(|t| json!({"expression": t.expression.trim(), "tone": t.tone.trim()})).collect())
}

/// An option with no text is shown as its value.
fn labelled(mut option: Value) -> Value {
    if option["label"].is_null() {
        option["label"] = option["value"].clone();
    }
    option
}

fn attributes(field: &FieldMeta) -> Vec<Value> {
    let mut out = vec![];
    let mut add = |key: &str, value: &str| out.push(json!({"key": key, "value": value}));
    if let Some(style) = &field.div_style {
        add("divStyle", style);
    }
    if let Some(texts) = &field.multilingual {
        add("languages", &if texts.languages.is_empty() { "en".into() } else { texts.languages.join(",") });
        if texts.multiline {
            add("multiline", "true");
        }
        if texts.auto_translate {
            add("autoTranslate", "true");
        }
        if texts.translatable == Some(false) {
            add("translatable", "false");
        }
    }
    if let Some(file) = &field.file_upload {
        if let Some(accept) = said(file.accept.as_deref()) {
            add("accept", accept);
        }
        if let Some(most) = file.max_bytes.filter(|m| *m > 0) {
            add("maxBytes", &most.to_string());
        }
        if file.multiple || matches!(field.kind, Kind::List(_)) {
            add("multiple", "true");
        }
        if let Some(storage) = said(file.storage.as_deref()) {
            add("storage", storage);
        }
    }
    out
}
