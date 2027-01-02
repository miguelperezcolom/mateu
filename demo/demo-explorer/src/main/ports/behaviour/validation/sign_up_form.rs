// Check the format on the form and reserve admin on the server.
use mateu::prelude::*;

#[ui("/sign-up", title = "Sign up")]
pub struct SignUpForm {
    #[field(required, pattern("^[a-z0-9_]{3,16}$"))] user_name: String,
    #[field(required)] email: String,
    #[field(required, min = 18, max = 120)] age: i64,
}

impl Default for SignUpForm {
    fn default() -> Self {
        Self {
            user_name: "".into(),
            email: "".into(),
            age: 0,
        }
    }
}

#[actions]
impl SignUpForm {
    #[button]
    fn sign_up(&self) -> Message {
        if self.user_name == "admin" {
            return Message::invalid("userName", "That user name is taken");
        }
        Message::new(format!("Welcome, {}!", self.user_name))
    }
}
