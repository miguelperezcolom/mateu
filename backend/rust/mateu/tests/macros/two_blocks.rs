use mateu::prelude::*;

#[ui("/orders")]
#[derive(Default)]
struct Orders {
    name: String,
}

#[actions]
impl Orders {
    #[button]
    fn pay(&self) -> Message {
        Message::new("paid")
    }
}

#[actions]
impl Orders {
    #[button]
    fn send(&self) {}
}

fn main() {}
