use mateu::prelude::*;

#[ui("/a")]
enum A {
    B,
}

#[model]
struct C(String);

#[derive(Choices)]
enum D {
    E(i32),
}

#[ui]
struct F {}

fn main() {}
