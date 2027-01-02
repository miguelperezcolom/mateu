//! Pages composed from what their fields are: figures make a dashboard; buttons and nothing to fill in, a welcome page.

use crate::component::{DashboardPanel, HeroSection, ResponsiveGrid, Scoreboard, VerticalLayout};
use crate::core::access::{Who, may_read};
use crate::core::naming::humanize;
use crate::meta::FieldMeta;
use crate::{Component, Model};

const STRETCH: &str = "align-items: stretch;";

/// The content of a page whose fields are components and ask for a template.
pub fn composed(page: &dyn Model, who: Who) -> Option<Component> {
    let meta = page.meta();
    if meta.fields.iter().all(|f| page.field(f.id).is_none_or(|v| v.component().is_none())) {
        return None;
    }
    let parts: Vec<(&FieldMeta, &Component)> =
        meta.fields.iter().filter(|f| may_read(who, f)).filter_map(|f| Some((f, page.field(f.id)?.component()?))).collect();
    match crate::core::view::page_type(page) {
        "dashboard" => Some(dashboard(&parts)),
        "landing" => Some(welcome(page, &parts)),
        _ => None,
    }
}

fn tile(field: &FieldMeta, content: &Component) -> Component {
    // The field's own styles go on what it holds: a composed page draws no box around it.
    let mut content = content.clone();
    for style in [&field.field_style, &field.div_style].into_iter().flatten().filter(|s| !s.is_empty()) {
        content.style = Some(match content.style.take().filter(|s| !s.is_empty()) {
            Some(own) => format!("{own};{style}"),
            None => style.clone(),
        });
    }
    let Some(panel) = &field.panel else { return content };
    let own = panel.title.clone().filter(|t| !t.is_empty()).or(field.label.clone()).unwrap_or_else(|| humanize(field.id));
    let mut out = DashboardPanel::new(own, content).id(field.id).col_span(panel.col_span.unwrap_or(1)).row_span(panel.row_span.unwrap_or(1));
    if let Some(subtitle) = panel.subtitle.clone().filter(|s| !s.is_empty()) {
        out = out.subtitle(subtitle);
    }
    out.into()
}

fn dashboard(parts: &[(&FieldMeta, &Component)]) -> Component {
    let mut items: Vec<Component> = vec![];
    let mut figures: Vec<Component> = vec![];
    for (field, part) in parts {
        if part.wire_type() == "MetricCard" {
            figures.push((*part).clone());
            continue;
        }
        if !figures.is_empty() {
            items.push(Scoreboard::new(std::mem::take(&mut figures)).into());
        }
        items.push(tile(field, part));
    }
    if !figures.is_empty() {
        items.push(Scoreboard::new(figures).into());
    }
    ResponsiveGrid::new(items).style(STRETCH).into()
}

fn welcome(page: &dyn Model, parts: &[(&FieldMeta, &Component)]) -> Component {
    let (calls, tiles): (Vec<_>, Vec<_>) = parts.iter().partition(|(_, part)| part.wire_type() == "Button");
    let title = page.hooks().title().or(page.meta().title.clone()).unwrap_or_default();
    let mut hero = HeroSection::new(title).centered(true);
    if let Some(subtitle) = page.hooks().subtitle().or(page.meta().subtitle.clone()) {
        hero = hero.subtitle(subtitle);
    }
    let hero = calls.into_iter().fold(hero, |hero, (_, call)| hero.child((*call).clone()));
    let mut content = vec![Component::from(hero)];
    if !tiles.is_empty() {
        content.push(ResponsiveGrid::new(tiles.into_iter().map(|(f, part)| tile(f, part)).collect::<Vec<_>>()).style(STRETCH).into());
    }
    VerticalLayout::new(content).into()
}
