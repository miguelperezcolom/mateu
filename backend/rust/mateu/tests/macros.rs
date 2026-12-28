//! What the macros say about code that is wrong: at the word that is, and in Mateu's terms.

#[test]
fn errors_point_at_the_word_that_is_wrong() {
    trybuild::TestCases::new().compile_fail("tests/macros/*.rs");
}
