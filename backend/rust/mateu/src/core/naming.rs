//! Names as people read them.

fn capital(text: &str) -> String {
    let mut chars = text.chars();
    chars.next().map(|c| c.to_uppercase().collect::<String>() + chars.as_str()).unwrap_or_default()
}

/// `birthDate` → `Birth date`.
pub fn humanize(name: &str) -> String {
    let mut out = String::new();
    let mut in_word = false;
    for c in name.chars() {
        if c == '_' {
            if !out.is_empty() && !out.ends_with(' ') {
                out.push(' ');
            }
            in_word = false;
            continue;
        }
        if c.is_uppercase() && in_word {
            out.push(' ');
        }
        out.extend(c.to_lowercase());
        in_word = c.is_alphanumeric();
    }
    capital(out.trim())
}

/// `humanize`, and `Order2` → `Order 2`.
pub fn humanize_type(name: &str) -> String {
    let mut out = String::new();
    let mut last: Option<char> = None;
    for c in humanize(name).chars() {
        if last.is_some_and(|l| (l.is_alphabetic() && c.is_numeric()) || (l.is_numeric() && c.is_alphabetic())) {
            out.push(' ');
        }
        out.push(c);
        last = Some(c);
    }
    out
}

/// The words of a name in lower case, with a space between them.
fn words(name: &str, separators: &[char]) -> String {
    let text: Vec<char> = name.chars().map(|c| if separators.contains(&c) { ' ' } else { c }).collect();
    let mut out = String::new();
    for (i, &c) in text.iter().enumerate() {
        if i > 0 {
            let before = text[i - 1];
            let next_lower = text.get(i + 1).is_some_and(char::is_ascii_lowercase);
            let boundary = (before.is_ascii_uppercase() && c.is_ascii_uppercase() && next_lower)
                || (!before.is_ascii_uppercase() && c.is_ascii_uppercase())
                || (before.is_ascii_alphabetic() && !c.is_ascii_alphabetic());
            if boundary && !out.ends_with(' ') {
                out.push(' ');
            }
        }
        if c != ' ' || !out.ends_with(' ') {
            out.extend(c.to_lowercase());
        }
    }
    out
}

/// `OUT_OF_STOCK`, `OutOfStock`, `out-of-stock` → `Out of stock`.
pub fn humanize_constant(name: &str) -> String {
    let out = words(name, &['.', '_', '-']);
    if out.chars().count() > 1 { capital(&out) } else { out }
}

/// `Save draft` → `saveDraft`: the id of a button that has only a label.
pub fn label_id(label: &str) -> String {
    let words = words(label, &['.']);
    let mut parts = words.split(' ');
    parts.next().unwrap_or_default().to_string() + &parts.map(capital).collect::<String>()
}

/// `split_line` → `splitLine`: the id of a method named in an option.
/// `Internet gateways` and `internetGateways` as they go in a route: `internet-gateways`.
pub fn kebab(name: &str) -> String {
    let mut out = String::new();
    let mut lower = false;
    for c in name.trim().chars() {
        if !c.is_alphanumeric() {
            if !out.ends_with('-') && !out.is_empty() {
                out.push('-');
            }
        } else {
            if c.is_uppercase() && lower && !out.ends_with('-') {
                out.push('-');
            }
            out.extend(c.to_lowercase());
        }
        lower = c.is_lowercase() || c.is_numeric();
    }
    out.trim_end_matches('-').into()
}

pub fn action_id(method: &str) -> String {
    let mut parts = method.split('_');
    let head = parts.next().unwrap_or_default();
    let mut chars = head.chars();
    let mut out: String = chars.next().map(|c| c.to_lowercase().collect::<String>() + chars.as_str()).unwrap_or_default();
    parts.for_each(|p| out.push_str(&capital(p)));
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_read_as_text() {
        assert_eq!(humanize("birthDate"), "Birth date");
        assert_eq!(humanize("info"), "Info");
        assert_eq!(humanize_type("PageHeader"), "Page header");
        assert_eq!(humanize_type("Order2Page"), "Order 2 page");
        assert_eq!(humanize_constant("OUT_OF_STOCK"), "Out of stock");
        assert_eq!(humanize_constant("OutOfStock"), "Out of stock");
        assert_eq!(humanize_constant("S"), "s");
        assert_eq!(label_id("Save draft"), "saveDraft");
        assert_eq!(label_id("Go home.now"), "goHomeNow");
        assert_eq!(action_id("split_line"), "splitLine");
        assert_eq!(action_id("splitLine"), "splitLine");
    }
}
