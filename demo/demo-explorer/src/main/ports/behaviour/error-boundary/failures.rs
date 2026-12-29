// Compare a business rule with an unexpected error.
use mateu::prelude::*;

#[ui("/error-boundary", title = "When things go wrong")]
pub struct Failures {
}

impl Default for Failures {
    fn default() -> Self {
        Self {
        }
    }
}

#[actions]
impl Failures {
    #[button]
    fn a_rule_of_the_business(&self) -> Result<Message, UserError> {
        Err(UserError::titled("Credit limit reached", "This customer cannot order more until they pay."))
    }

    #[button]
    fn a_bug(&self) -> Result<Message, std::io::Error> {
        Err(std::io::Error::other("Missing customer acme"))
    }
}
