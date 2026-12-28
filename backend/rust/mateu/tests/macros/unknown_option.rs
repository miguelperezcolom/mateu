use mateu::prelude::*;

#[ui("/a", titel = "A")]
#[derive(Default)]
struct A {
    #[field(requird)]
    name: String,
    #[field(date = "today")]
    day: String,
}

#[actions]
impl A {
    #[buton]
    fn save(&self) {}
    #[button(selection = "several")]
    fn send(&self) {}
}

fn main() {}
