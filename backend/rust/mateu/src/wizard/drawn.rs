//! A wizard on the wire: where the user is, the fields of the step and the buttons to leave it.

use super::{AnyDraftable, SAVE_AND_CLOSE, SAVE_DRAFT, STEP, SkipButton, Wizard};
use crate::core::build::{Node, metadata, new_id, obj, on, said};
use crate::core::drawing::Drawing;
use crate::core::header::triggered;
use crate::core::request::Rq;
use crate::core::state::SEAL;
use crate::core::view::wire_action;
use crate::definitions::REST_FETCH;
use crate::listing::Offer;
use crate::meta::{ActionMeta, FieldMeta, TypeMeta};
use crate::{Component, Model};
use serde_json::{Value, json};

const ASIDE: &str = "flex: 0 0 15rem; align-self: flex-start; position: sticky; top: 1rem; border-left: 1px solid \
    var(--lumo-contrast-10pct, rgba(0,0,0,.08)); padding-left: 1.5rem;";

/// The steps of a type, and which of them apply to a wizard of it.
pub struct Steps {
    pub total: i64,
    pub completion: Option<&'static ActionMeta>,
}

fn step_of(field: &FieldMeta) -> i64 {
    field.step.unwrap_or(1)
}

impl Steps {
    pub fn of(page: &'static TypeMeta) -> Self {
        let total = page.fields.iter().map(step_of).max().unwrap_or(1).max(1);
        Self { total, completion: page.actions.iter().find(|a| a.wizard_completion.is_some()) }
    }
    /// The last one with something to fill in: after it, a completion shows its result.
    fn last(&self) -> i64 {
        // The only step of a wizard is no result: nothing was done before it.
        if self.completion.is_some() && self.total > 1 { self.total - 1 } else { self.total }
    }
    pub fn applies(&self, wizard: &dyn Wizard, step: i64) -> bool {
        step > self.last() || wizard.step_applies(step)
    }
    /// The one with nothing to fill in.
    pub fn is_result(&self, step: i64) -> bool {
        self.completion.is_some() && self.total > 1 && step == self.total
    }
    pub fn applicable(&self, wizard: &dyn Wizard) -> Vec<i64> {
        (1..=self.last()).filter(|s| self.applies(wizard, *s)).collect()
    }
    pub fn applicable_until(&self, page: &dyn Model, step: i64) -> Vec<i64> {
        let mut out = page.facets().wizard.map(|w| self.applicable(w)).unwrap_or_default();
        out.retain(|s| *s <= step);
        out
    }
    pub fn next(&self, wizard: &dyn Wizard, step: i64) -> Option<i64> {
        self.applicable(wizard).into_iter().find(|s| *s > step)
    }
    pub fn previous(&self, wizard: &dyn Wizard, step: i64) -> Option<i64> {
        self.applicable(wizard).into_iter().rev().find(|s| *s < step)
    }
    /// The step whose button completes the wizard.
    pub fn completing(&self, wizard: &dyn Wizard) -> i64 {
        self.applicable(wizard).last().copied().unwrap_or(self.last())
    }
    pub fn offered_early(&self, wizard: &dyn Wizard, step: i64) -> bool {
        let from = self.completion.and_then(|c| c.wizard_completion.as_ref()?.available_from_step);
        from.is_some_and(|from| from <= step) && step < self.completing(wizard)
    }
}

impl Drawing<'_> {
    /// `label` or `Step 2`.
    fn named(&self, wizard: &dyn Wizard, step: i64) -> String {
        wizard.step_title(step).map_or_else(|| format!("Step {step}"), |title| self.t(&title))
    }

    /// The wizard at the drawing's step.
    pub fn wizard(&self, page: &dyn Model, rq: &Rq) -> Value {
        let (meta, facets) = (page.meta(), page.facets());
        let Some(wizard) = facets.wizard else { return Value::Null };
        let steps = Steps::of(meta);
        let step = self.step.unwrap_or(1).clamp(1, steps.total);
        let has_result = steps.completion.is_some() && steps.total > 1;
        let is_result = steps.is_result(step);
        let look = meta.wizard.clone().unwrap_or_default();
        let kind = look.progress.as_deref().unwrap_or("bar");
        let title = Node::new("Text", json!({"text": self.title_of(page), "container": "h2"})).style("margin: 0;").done();

        let shown: Vec<i64> = (1..=if has_result { steps.total - 1 } else { steps.total }).filter(|s| steps.applies(wizard, *s)).collect();
        let position = if is_result { shown.len() } else { shown.iter().filter(|s| **s <= step).count().max(1) };
        let result_title = has_result.then(|| self.named(wizard, steps.total));
        let marks = |titled: bool| -> Vec<Value> {
            let status = |s: i64| {
                if is_result || s < step {
                    "done"
                } else if s == step {
                    "current"
                } else {
                    "upcoming"
                }
            };
            let title = |s: i64| if titled { self.named(wizard, s) } else { format!("Step {s}") };
            shown.iter().map(|s| json!({"id": format!("step-{s}"), "title": title(*s), "status": status(*s)})).collect()
        };
        let progress = if kind == "steps" {
            Node::new("ProgressSteps", json!({"steps": marks(true), "resultTitle": result_title})).id("fieldId")
        } else {
            let place = self.t("Step {0} of {1}").replace("{0}", &position.to_string()).replace("{1}", &shown.len().to_string());
            let text = match said(self.opt_t(wizard.step_title(step).as_deref()).as_deref()) {
                name if is_result => name.map(String::from),
                Some(name) => Some(format!("{place} · {name}")),
                None => Some(place),
            };
            Node::new("ProgressBar", json!({"value": position, "max": shown.len(), "text": text}))
        };
        let progress = progress.style("width: 100%;").done();

        let card = || {
            let fields = self.step_card(page, step, is_result);
            Node::new("Div", json!({})).children(vec![fields]).style("width: 100%; margin-top: 1rem;").done()
        };
        let mut body = match look.layout.as_deref() {
            Some("accordion") => vec![self.accordion(page, wizard, &steps, step, is_result)],
            Some("accumulative") => self.answers_so_far(page, wizard, &steps, step).into_iter().chain([card()]).collect(),
            _ => vec![card()],
        };
        let buttons = if is_result { vec![] } else { self.step_buttons(wizard, facets.draftable, &steps, step, (look.back.as_deref(), look.next.as_deref())) };
        body.push(Node::new("HorizontalLayout", json!({"justification": "END"})).children(buttons).style("margin-top: 1rem;").done());

        let stacked = |children: Vec<Value>| Node::new("VerticalLayout", json!({})).children(children).style("width: 100%").done();
        let layout = if kind == "rail" {
            let counter = Node::new("Text", json!({"text": format!("{position} | {}", shown.len())}));
            let counter = counter.style("font-size: 2rem; font-weight: 300; margin: 0 0 1rem; letter-spacing: .1em;").done();
            let props = json!({"steps": marks(false), "vertical": true, "resultTitle": result_title});
            let rail = vec![counter, Node::new("ProgressSteps", props).id("fieldId").done()];
            let main = stacked(std::iter::once(title).chain(body).collect());
            let columns = vec![
                Node::new("VerticalLayout", json!({})).children(vec![main]).style("flex: 1; min-width: 0;").done(),
                Node::new("VerticalLayout", json!({})).children(rail).style(ASIDE).done(),
            ];
            Node::new("HorizontalLayout", json!({})).children(columns).style("align-items: flex-start; gap: 2rem; width: 100%;").done()
        } else {
            stacked([title, progress].into_iter().chain(body).collect())
        };
        // The page's own bars and header pieces, as any page's; its h2 already names it.
        let (toolbar, buttons, header_actions) = self.page_actions(page);
        let subtitle = self.opt_t(page.hooks().subtitle().or(meta.subtitle.clone()).as_deref());
        let (banners, badges, kpis) = (self.banners(page), self.badges(page), self.key_figures(page));
        let head = obj(json!({
            "toolbar": toolbar, "buttons": buttons, "subtitle": subtitle, "banners": banners, "badges": badges, "kpis": kpis,
        }));
        let bare = head.values().all(|v| v.is_null() || v.as_array().is_some_and(Vec::is_empty));
        let layout = if bare { layout } else { Node::around(metadata("Page", Value::from(head))).children(vec![layout]).done() };
        let mut actions = self.step_actions(page, wizard, &steps, step, is_result);
        for action in header_actions.into_actions() {
            if !actions.iter().any(|a| a["id"] == action["id"]) {
                actions.push(action);
            }
        }
        // What the class's triggers and the buttons of the step run: unadvertised, the browser drops them.
        let drawn = meta.fields.iter().filter(|f| f.step.unwrap_or(1) == step && self.visible(f));
        let of_buttons = drawn.filter_map(|f| page.field(f.id)?.component()).flat_map(Component::action_ids);
        for id in of_buttons.chain(triggered(meta)) {
            if !actions.iter().any(|a| a["id"] == id.as_str()) && self.offered(meta, |a| a.id == id).next().is_some() {
                actions.push(json!({"id": id, "validationRequired": false}));
            }
        }
        let mut initial = self.state_of(page);
        initial.insert(STEP.into(), step.into());
        if let Some(seal) = self.sealed(page) {
            initial.insert(SEAL.into(), seal.into());
        }
        obj(json!({
            "type": "ServerSide", "id": new_id(), "serverSideType": meta.name, "route": rq.consumed_route.as_deref().unwrap_or("_empty"),
            "children": [layout], "style": "max-width:900px;margin: auto;", "initialData": initial,
            "actions": actions, "triggers": self.triggers(meta), "rules": self.rules(page),
            "pageWidth": meta.page_width.clone().or_else(|| page.hooks().page_width()), "pageType": meta.page_template.as_deref().unwrap_or("process"),
            "validations": self.client_validations(page),
        }))
        .into()
    }

    /// The form of one step.
    fn step_card(&self, page: &dyn Model, step: i64, read_only: bool) -> Value {
        let mut inside = self.clone();
        inside.step = Some(step);
        inside.owners = vec![page.meta()];
        let meta = page.meta();
        let fields: Vec<_> = meta.fields.iter().filter(|f| inside.visible(f)).collect();
        let columns = match meta.form_layout.as_ref().and_then(|l| l.columns) {
            Some(columns) if columns >= 1 => columns,
            _ if meta.zones.is_empty() && fields.len() <= 6 => 1,
            _ => 2,
        };
        self.plain_card(inside.map_fields(&fields, page, read_only), columns, self.labels_aside(meta, &fields, columns))
    }

    /// A panel for each step: the ones to come stay shut and empty.
    fn accordion(&self, page: &dyn Model, wizard: &dyn Wizard, steps: &Steps, step: i64, is_result: bool) -> Value {
        let panel = |s: i64| {
            let form = if s > step { vec![] } else { vec![self.step_card(page, s, s < step || is_result)] };
            let props = json!({"label": self.named(wizard, s), "active": on(s == step), "disabled": on(s > step)});
            Node::new("AccordionPanel", props).children(vec![Node::new("Div", json!({})).children(form).style("width: 100%;").done()]).done()
        };
        let panels = (1..=steps.total).filter(|s| steps.applies(wizard, *s)).map(panel).collect();
        Node::new("AccordionLayout", json!({})).children(panels).style("width: 100%;").done()
    }

    /// What the user answered in the steps before this one.
    fn answers_so_far(&self, page: &dyn Model, wizard: &dyn Wizard, steps: &Steps, step: i64) -> Option<Value> {
        let text = |text: &str, container: &str| Node::new("Text", json!({"text": text, "container": container}));
        let mut lines = vec![];
        for s in (1..step).filter(|s| steps.applies(wizard, *s)) {
            let mut inside = self.clone();
            inside.step = Some(s);
            let answers: Vec<_> = page.meta().fields.iter().filter(|f| inside.visible(f)).filter_map(|f| Some((f, self.answer_text(page, f)?))).collect();
            if answers.is_empty() {
                continue;
            }
            let look = "margin: 0.5rem 0 0.15rem 0; color: var(--lumo-secondary-text-color); font-size: var(--lumo-font-size-s);";
            lines.push(text(&self.named(wizard, s), "h5").style(look).done());
            for (field, answer) in answers {
                let label = text(&format!("{}:", self.label(Some(page), field)), "span");
                let label = label.style("font-weight: 600; min-width: 8rem; color: var(--lumo-secondary-text-color);").done();
                let line = Node::new("HorizontalLayout", json!({"spacing": false})).children(vec![label, text(&answer, "span").done()]);
                lines.push(line.style("gap: 0.5rem; align-items: baseline;").done());
            }
        }
        if lines.is_empty() {
            return None;
        }
        lines.insert(0, text(&self.t("Previous answers"), "h4").style("margin: 0 0 0.25rem 0;").done());
        let content = Node::new("VerticalLayout", json!({})).children(lines).style("gap: 0;").done();
        Some(Node::new("Card", json!({"content": content})).style("width: 100%;").done())
    }

    fn answer_text(&self, page: &dyn Model, field: &FieldMeta) -> Option<String> {
        if field.password {
            return None;
        }
        if let Some(nested) = page.field(field.id)?.model() {
            // What its author wrote of it, as it is.
            return nested.text();
        }
        let value = page.field(field.id)?.to_wire();
        let offered = self.options(field, Some(page));
        let one = |v: &Value| {
            let text = v.as_str().map_or_else(|| v.to_string(), String::from);
            offered.iter().find(|o| o["value"] == *v).and_then(|o| o["label"].as_str().map(String::from)).unwrap_or(text)
        };
        let text = match &value {
            Value::Null | Value::Object(_) => return None,
            Value::Array(items) => items.iter().filter(|i| !i.is_object()).map(one).collect::<Vec<_>>().join(", "),
            value => one(value),
        };
        said(Some(&text)).map(String::from)
    }

    fn step_buttons(
        &self,
        wizard: &dyn Wizard,
        drafts: Option<&dyn AnyDraftable>,
        steps: &Steps,
        step: i64,
        (back, next): (Option<&str>, Option<&str>),
    ) -> Vec<Value> {
        let button = |label: &str, id: &str, style: Option<&str>| {
            Node::new("Button", json!({"label": self.t(label), "actionId": id, "buttonStyle": style, "color": "normal"})).done()
        };
        let completion = |action: &ActionMeta, style: Option<&str>| {
            let label = action.wizard_completion.as_ref().and_then(|c| c.label.clone()).unwrap_or_else(|| crate::core::naming::humanize(action.id));
            button(&label, action.id, style)
        };
        let mut out = vec![];
        if steps.previous(wizard, step).is_some() {
            out.push(button(said(back).unwrap_or("Back"), "back", None));
        }
        let following = steps.next(wizard, step);
        if following.is_some() && wizard.step_skippable(step) && wizard.skip_button() != SkipButton::Off {
            let mut skip = button("Skip", "skip", Some("tertiary"));
            skip["id"] = "skip".into();
            if wizard.skip_button() == SkipButton::Disabled {
                skip["metadata"]["disabled"] = true.into();
            }
            out.push(skip);
        }
        for (label, id) in [("Save", SAVE_DRAFT), ("Save and close", SAVE_AND_CLOSE)] {
            let Some(offer) = drafts.map(|d| d.button(id)).filter(|offer| *offer != Offer::Off) else { continue };
            let mut save = button(label, id, None);
            save["id"] = id.into();
            if offer == Offer::Disabled {
                save["metadata"]["disabled"] = true.into();
            }
            out.push(save);
        }
        if let Some(action) = steps.completion.filter(|_| steps.offered_early(wizard, step)) {
            out.push(completion(action, None));
        }
        out.push(match steps.completion.filter(|_| step == steps.completing(wizard)) {
            Some(action) => completion(action, Some("primary")),
            None => button(if following.is_some() { said(next).unwrap_or("Next") } else { "Finish" }, "next", Some("primary")),
        });
        out
    }

    fn step_actions(&self, page: &dyn Model, wizard: &dyn Wizard, steps: &Steps, step: i64, is_result: bool) -> Vec<Value> {
        let plain = |id: &str, validates: bool| json!({"id": id, "validationRequired": validates});
        let mut out = vec![];
        if !is_result {
            out.push(plain("next", true));
        }
        if let Some(action) = steps.completion.filter(|_| step == steps.completing(wizard) || steps.offered_early(wizard, step)) {
            out.push(wire_action(action.id, Some(action), true).into());
        }
        if !is_result {
            out.push(plain("skip", false));
            if page.facets().draftable.is_some() {
                out.extend([plain(SAVE_DRAFT, false), plain(SAVE_AND_CLOSE, false)]);
            }
            out.push(plain("back", false));
        }
        out.extend(self.inner_actions(page).into_iter().map(Value::from));
        if self.asks_the_server(page) {
            out.push(plain(REST_FETCH, false));
        }
        out
    }
}
