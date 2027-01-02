//! Pages in steps: `#[field(step = 2)]` says the step of a field, `#[wizard_completion]` the method that ends it.

mod drawn;

use crate::core::drawing::Drawing;
use crate::core::increment::Increment;
use crate::core::request::{Answer, Exchange};
use crate::core::sync::{Made, Outcome};
use crate::core::validation::{NOT_READ, TITLE, described, is_blank};
use crate::effect::{ActionError, Effect, Message, Pending, UiCommand, UserError};
use crate::listing::Offer;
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

/// A wizard that is left half-way and taken up again: each step has the buttons Save, and Save and close. What is in it is
/// not checked, since it is not finished. Whose the draft is, is for its code to say: it has the caller in `Page::opened`.
pub trait Draftable: Wizard {
    /// Keeps what there is. `Effect::None` tells the user that the draft is saved; any other is what they get.
    fn save_draft(&self) -> impl Future<Output = Result<Effect, ActionError>> + Send;
    /// Where Save and close goes. With `Effect::None`, to `/`; a message takes the place of the one that says the draft is
    /// saved; any other is what happens.
    fn close_draft(&self) -> Effect {
        Effect::None
    }
    /// The step the wizard opens on: the one the user left. `None` for the first.
    fn resume_step(&self) -> impl Future<Output = Result<Option<i64>, ActionError>> + Send {
        async { Ok(None) }
    }
    fn save_draft_button(&self) -> Offer {
        Offer::On
    }
    fn save_and_close_button(&self) -> Offer {
        Offer::On
    }
}

/// A `Draftable`, as the core asks it.
pub trait AnyDraftable: Send + Sync {
    fn save_draft(&self) -> Pending<'_, Effect>;
    fn close_draft(&self) -> Effect;
    fn resume_step(&self) -> Pending<'_, Option<i64>>;
    fn button(&self, action_id: &str) -> Offer;
}
impl<T: Draftable> AnyDraftable for T {
    fn save_draft(&self) -> Pending<'_, Effect> {
        Box::pin(Draftable::save_draft(self))
    }
    fn close_draft(&self) -> Effect {
        Draftable::close_draft(self)
    }
    fn resume_step(&self) -> Pending<'_, Option<i64>> {
        Box::pin(Draftable::resume_step(self))
    }
    fn button(&self, action_id: &str) -> Offer {
        if action_id == SAVE_DRAFT { self.save_draft_button() } else { self.save_and_close_button() }
    }
}

const SAVE_DRAFT: &str = "saveDraft";
const SAVE_AND_CLOSE: &str = "saveAndClose";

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
    let mut step = made.state.get(STEP).and_then(serde_json::Value::as_f64).map_or(1, |n| n as i64).clamp(1, steps.total);
    let facets = made.page.facets();
    // Only when it opens: who is in it already is where they are.
    if let (Some(wizard), Some(drafts)) = (facets.wizard, facets.draftable)
        && exchange.rq.is_load()
        && !exchange.rq.component_state.contains_key(STEP)
        && let Some(left) = drafts.resume_step().await?.filter(|left| steps.applicable(wizard).contains(left))
    {
        step = left;
    }
    drawing.step = Some(step);
    let id = exchange.rq.action_id.as_str();
    if id.is_empty() {
        return Ok(Some(at(exchange, &drawing, &made, step)));
    }
    if id == SAVE_DRAFT || id == SAVE_AND_CLOSE {
        return draft(exchange, &drawing, &made, step).await.map(Some);
    }
    let completes = steps.completion.is_some_and(|c| c.id == id);
    if !completes && !MOVES.contains(&id) {
        return Ok(Some(match exchange.run(&mut drawing, &mut made).await? {
            Outcome::Answer(answer) => answer,
            Outcome::Effect(effect) => over(exchange, &drawing, &made, effect, step),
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

/// What a method of the wizard answered, on the wizard: nothing redraws it with what the method left in it, and a
/// message is said over it (Java's WizardActionDispatcher).
fn over(exchange: Exchange, drawing: &Drawing, made: &Made, effect: Effect, step: i64) -> Increment {
    if !is_only_messages(&effect) {
        return after(exchange, drawing, made, effect, step);
    }
    let (again, rest) = effect.without_refresh();
    let mut page = at(exchange, drawing, made, step);
    // Only messages: the page did not change its name.
    if !again && !matches!(rest, Effect::None) {
        page.commands.clear();
    }
    page.and(exchange.answer(drawing, &*made.page, rest))
}

fn is_only_messages(effect: &Effect) -> bool {
    match effect {
        Effect::None | Effect::Refresh | Effect::Message(_) => true,
        Effect::Many(effects) => effects.iter().all(is_only_messages),
        _ => false,
    }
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
    // Done: nothing, or a message that is no error or the wizard itself with nothing else to look at first (an error, a
    // dialog, a page). Commands go along with it (Java's WizardActionDispatcher). Anything else is the answer, and the
    // wizard stays on its step.
    if !matches!(outcome, Effect::None) && !is_completed(&outcome) {
        return Ok(after(exchange, drawing, &made, outcome, step));
    }
    let mut result = at(exchange, drawing, &made, steps.total);
    let said = outcome.without_refresh().1;
    // Something is said with it: the page did not change its name (Java's wire).
    if !matches!(said, Effect::None) {
        result.commands.clear();
    }
    Ok(result.and(exchange.answer(drawing, &*made.page, said)))
}

/// Whether what the completion answered says that it is done.
fn is_completed(answer: &Effect) -> bool {
    fn scan(answer: &Effect, done: &mut bool) -> bool {
        match answer {
            Effect::Refresh => *done = true,
            Effect::Message(message) if !message.is_error() => *done = true,
            Effect::Command(_) | Effect::None => {}
            Effect::Many(all) => return all.iter().all(|a| scan(a, done)),
            _ => return false,
        }
        true
    }
    let mut done = false;
    scan(answer, &mut done) && done
}

/// Keeps what there is, and leaves if that is what was asked.
async fn draft(exchange: Exchange<'_>, drawing: &Drawing<'_>, made: &Made, step: i64) -> Result<Increment, ActionError> {
    let id = exchange.rq.action_id.as_str();
    let has_form = !Steps::of(made.page.meta()).is_result(step);
    let Some(drafts) = made.page.facets().draftable.filter(|d| has_form && d.button(id) == Offer::On) else {
        return Ok(at(exchange, drawing, made, step));
    };
    // It would be saved as another value, and the user would not know.
    if let Some(lost) = made.unread.iter().find(|u| !u.blank) {
        return Err(UserError::titled(TITLE, format!("{}: {NOT_READ}", lost.key)).into());
    }
    exchange.about_to_run(Some(made.page.meta()), &[SAVE_DRAFT, id]).await?;
    let saved = drafts.save_draft().await?;
    let is_wrong = matches!(&saved, Effect::Message(message) if message.is_error());
    let told = || Effect::from(Message::success(drawing.t("Draft saved")));
    if id == SAVE_DRAFT || is_wrong {
        return Ok(after(exchange, drawing, made, if matches!(saved, Effect::None) { told() } else { saved }, step));
    }
    let (told, there) = match (drafts.close_draft(), saved) {
        (Effect::Message(own), _) => (own.into(), Effect::navigate("/")),
        (close, saved) => {
            (if matches!(saved, Effect::Message(_)) { saved } else { told() }, if matches!(close, Effect::None) { Effect::navigate("/") } else { close })
        }
    };
    Ok(after(exchange, drawing, made, Effect::Many(vec![told, UiCommand::mark_as_clean().into(), there]), step))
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
                    exchange.about_to_run(Some(made.page.meta()), &["finish", "next"]).await?;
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
