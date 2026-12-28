use mateu::prelude::*;

#[ui("/a", title = "A")]
#[derive(Default)]
struct A {
    #[field(label = 3)]
    name: String,
    when: std::time::Duration,
}

#[actions]
impl A {
    #[button]
    fn save(&self) -> std::time::Duration {
        std::time::Duration::ZERO
    }
    #[action]
    fn send(&self, _text: u8) {}
}

fn main() {}
