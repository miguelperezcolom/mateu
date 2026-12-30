//! What the user reads when something fails: the text of the errors meant for them, and a reference to the rest.

use super::increment::Increment;
use crate::Mateu;
use crate::context::RequestContext;
use crate::effect::{ActionError, UserError};
use serde_json::{Value, json};
use std::error::Error;

fn message(title: &str, text: &str) -> Value {
    json!({"variant": "error", "position": "middle", "title": title, "text": text, "duration": 0, "persistence": "sticky"})
}

/// The answer to a request that failed. A bug is logged with the reference the user reads.
pub fn increment(mateu: &Mateu, error: &ActionError, action_id: &str, request: &RequestContext) -> Increment {
    let reference = &request.correlation_id;
    if let Some(own) = error.find::<UserError>() {
        let title = own.title.as_deref().filter(|t| !t.is_empty()).unwrap_or("Error");
        return Increment::message(message(&mateu.told(title, request), &mateu.told(&own.message, request)));
    }
    let last = logged(mateu, error, action_id, reference);
    Increment::message(if mateu.shows_errors() {
        message("Error", &format!("{last} (ref {reference})"))
    } else {
        message("Something went wrong", &format!("An unexpected error occurred. Reference: {reference}"))
    })
}

/// Logs a bug with the reference the user reads. What is under everything else is given back.
pub fn logged(mateu: &Mateu, error: &ActionError, action_id: &str, reference: &str) -> String {
    let mut chain = vec![];
    let mut next: Option<&(dyn Error + 'static)> = Some(&*error.0);
    while let Some(e) = next {
        chain.push(e.to_string());
        next = e.source();
    }
    mateu.log(&format!("Error handling action {action_id} [ref {reference}]: {}", chain.join(": ")));
    chain.pop().unwrap_or_default()
}

/// A panic in the application's code, as an error.
#[derive(Debug)]
pub struct Panicked(pub String);
impl std::fmt::Display for Panicked {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "panicked: {}", self.0)
    }
}
impl Error for Panicked {}

/// `future`, whose panics are errors: one page that fails must not take the connection with it.
pub async fn caught<T>(future: impl Future<Output = Result<T, ActionError>> + Send) -> Result<T, ActionError> {
    use std::panic::{AssertUnwindSafe, catch_unwind};
    let mut future = Box::pin(future);
    std::future::poll_fn(move |context| {
        // The future is dropped after a panic and what it borrowed is shared and read-only: nothing half done is seen.
        catch_unwind(AssertUnwindSafe(|| future.as_mut().poll(context))).unwrap_or_else(|panic| {
            let text = panic.downcast_ref::<&str>().map(|s| s.to_string()).or_else(|| panic.downcast_ref::<String>().cloned());
            std::task::Poll::Ready(Err(Panicked(text.unwrap_or_default()).into()))
        })
    })
    .await
}
