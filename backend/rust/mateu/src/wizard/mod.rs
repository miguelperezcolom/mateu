//! Pages in steps: `#[field(step = 2)]` says the step of a field, `#[wizard_completion]` the method that ends it.

mod drawn;

use crate::core::drawing::Drawing;
use crate::core::increment::Increment;
use crate::core::request::{Answer, Exchange};
use crate::core::sync::{Made, Outcome};
use crate::core::validation::{TITLE, described, is_blank};
use crate::effect::{ActionError, Effect, UserError};
use crate::meta::TypeMeta;
use drawn::Steps;

/// What a page in steps decides on its way. The steps count from 1.
///
/// With a `#[wizard_completion]` method, the last step only shows its result; without one, `finish` ends it.
pub trait Wizard: Send + Sync {
    fn step_title(&self, _step: i64) -> Option<String> {
        None
    }
    /// A step that does not apply is passed over, both ways.
    fn step_applies(&self, _step: i64) -> bool {
        true
    }
    fn step_skippable(&self, _step: i64) -> bool {
        false
    }
    fn skip_button(&self) -> SkipButton {
        SkipButton::On
    }
    /// An answer keeps the user where they are, and is what they get.
    fn before_step(&mut self, _from: i64, _to: i64) -> Option<Effect> {
        None
    }
    /// The user goes on to a later step.
    fn on_next(&mut self, _from: i64, _to: i64) {}
    /// The user finished, in a wizard with no `#[wizard_completion]`.
    fn finish(&mut self) -> Result<Effect, ActionError> {
        Ok(Effect::None)
    }
}

/// The button to skip a step that can be skipped.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub enum SkipButton {
    #[default]
    On,
    Disabled,
    Off,
}

const STEP: &str = "__step";
const MOVES: &[&str] = &["next", "back", "skip", "goToStep"];

/// Asked once the page's type is known, before it is made as an ordinary page.
pub(crate) async fn for_type(exchange: Exchange<'_>, page: &'static TypeMeta) -> Answer {
    if (page.create)().facets().wizard.is_none() {
        return Ok(None);
    }
    let mut drawing = exchange.drawing();
    let mut made = exchange.made(page, &mut drawing)?;
    exchange.with_lists(&mut drawing, &*made.page).await?;
    let steps = Steps::of(page);
    let step = made.state.get(STEP).and_then(serde_json::Value::as_f64).map_or(1, |n| n as i64).clamp(1, steps.total);
    drawing.step = Some(step);
    let id = exchange.rq.action_id.as_str();
    if id.is_empty() {
        return Ok(Some(at(exchange, &drawing, &made, step)));
    }
    let completes = steps.completion.is_some_and(|c| c.id == id);
    if !completes && !MOVES.contains(&id) {
        return Ok(Some(match exchange.run(&mut drawing, &mut made).await? {
            Outcome::Answer(answer) => answer,
            Outcome::Effect(effect) => after(exchange, &drawing, &made, effect, step),
        }));
    }
    if completes { complete(exchange, &drawing, made, step).await } else { travel(exchange, &drawing, made, step).await }.map(Some)
}

/// The page at a step.
fn at(exchange: Exchange, drawing: &Drawing, made: &Made, step: i64) -> Increment {
    let mut drawing = drawing.clone();
    drawing.step = Some(step);
    let component = drawing.wizard(&*made.page, exchange.rq);
    drawing.fragment(&*made.page, component, exchange.rq)
}

/// What an effect does; the page drawn again is the page at its step.
fn after(exchange: Exchange, drawing: &Drawing, made: &Made, effect: Effect, step: i64) -> Increment {
    let (again, rest) = effect.without_refresh();
    let drawn = if again { at(exchange, drawing, made, step) } else { Increment::default() };
    drawn.and(exchange.answer(drawing, &*made.page, rest))
}

/// The browser checks a step before it leaves it; here it is checked again.
fn ensure_filled(drawing: &Drawing, made: &Made, steps: impl IntoIterator<Item = i64>) -> Result<(), ActionError> {
    let meta = made.page.meta();
    for step in steps {
        let mut drawing = drawing.clone();
        drawing.step = Some(step);
        let blank = |id: &str| made.page.field(id).is_none_or(|v| v.model().is_none() && v.component().is_none() && is_blank(&v.to_wire()));
        let missing = meta.fields.iter().filter(|f| f.required && f.hidden_when().is_none() && drawing.visible(f) && drawing.editable(meta, f) && blank(f.id));
        let missing: Vec<_> = missing.map(|f| drawing.label(None, f)).collect();
        if !missing.is_empty() {
            return Err(UserError::new(format!("{}: {}", drawing.t("Fill in the required fields"), missing.join(", "))).into());
        }
        let broken = drawing.violations(&*made.page, &made.unread);
        if !broken.is_empty() {
            return Err(UserError::titled(TITLE, described(&broken)).into());
        }
    }
    Ok(())
}

async fn complete(exchange: Exchange<'_>, drawing: &Drawing<'_>, mut made: Made, step: i64) -> Result<Increment, ActionError> {
    let steps = Steps::of(made.page.meta());
    let (completing, early) = made.page.facets().wizard.map_or((step, false), |w| (steps.completing(w), steps.offered_early(w, step)));
    let Some(action) = steps.completion.filter(|_| step == completing || early) else {
        return Err(UserError::new("The wizard cannot complete from this step").into());
    };
    ensure_filled(drawing, &made, steps.applicable_until(&*made.page, step))?;
    exchange.ensure_own(drawing, &made, action).await?;
    if let Some(veto) = made.page.steps().and_then(|w| w.before_step(step, steps.total)) {
        return Ok(after(exchange, drawing, &made, veto, step));
    }
    let outcome = exchange.run_own(&mut made, action).await?;
    Ok(match outcome {
        Effect::Message(message) if message.is_error() => after(exchange, drawing, &made, Effect::Message(message), step),
        Effect::None | Effect::Refresh | Effect::Message(_) => {
            let result = at(exchange, drawing, &made, steps.total);
            result.and(exchange.answer(drawing, &*made.page, outcome.without_refresh().1))
        }
        other => after(exchange, drawing, &made, other, step),
    })
}

/// Back, on, over a step, or to one that is already done.
async fn travel(exchange: Exchange<'_>, drawing: &Drawing<'_>, mut made: Made, step: i64) -> Result<Increment, ActionError> {
    let steps = Steps::of(made.page.meta());
    let Some(wizard) = made.page.facets().wizard else { return Ok(Increment::default()) };
    let mut forward = false;
    let target = match exchange.rq.action_id.as_str() {
        "next" => {
            forward = true;
            if steps.completion.is_some() && step >= steps.completing(wizard) {
                None
            } else {
                let next = steps.next(wizard, step);
                if next.is_none() {
                    ensure_filled(drawing, &made, steps.applicable_until(&*made.page, step))?;
                    exchange.once.claim().await?;
                    let effect = made.page.steps().map_or(Ok(Effect::None), |w| w.finish())?;
                    return Ok(after(exchange, drawing, &made, effect, step));
                }
                ensure_filled(drawing, &made, [step])?;
                next
            }
        }
        "skip" => {
            forward = true;
            steps.next(wizard, step).filter(|_| wizard.step_skippable(step) && wizard.skip_button() == SkipButton::On)
        }
        "back" => steps.previous(wizard, step),
        _ => {
            let named = exchange.rq.parameter("_stepId").and_then(|s| s.strip_prefix("step-")?.parse().ok());
            named.filter(|n: &i64| *n >= 1 && *n < step && steps.applies(wizard, *n))
        }
    };
    let Some(target) = target else { return Ok(at(exchange, drawing, &made, step)) };
    let Some(wizard) = made.page.steps() else { return Ok(Increment::default()) };
    if let Some(veto) = wizard.before_step(step, target) {
        return Ok(after(exchange, drawing, &made, veto, step));
    }
    if forward {
        wizard.on_next(step, target);
    }
    Ok(at(exchange, drawing, &made, target))
}
