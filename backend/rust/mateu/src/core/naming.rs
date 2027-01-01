//! Names as people read them.

fn capital(text: &str) -> String {
    let mut chars = text.chars();
    chars.next().map(|c| c.to_uppercase().collect::<String>() + chars.as_str()).unwrap_or_default()
}

/// A version or a code (`V2`, `S3`) keeps its capital, as Java's Humanizer keeps it.
fn is_code(text: &[char]) -> bool {
    let digits = text.iter().skip(1).take_while(|c| c.is_ascii_digit()).count();
    text.first().is_some_and(char::is_ascii_uppercase)
        && digits > 0
        && !text.get(1 + digits).is_some_and(char::is_ascii_lowercase)
}

/// A number is a word of its own after a word (`line1`), not after a single letter (`V2`).
fn number_starts_a_word(text: &[char], i: usize) -> bool {
    i > 1
        && text[i].is_ascii_digit()
        && text[i - 2].is_alphabetic()
        && text[i - 1].is_alphabetic()
        && (text[i - 2].is_uppercase() || text[i - 1].is_lowercase())
}

/// `birthDate` → `Birth date`.
pub fn humanize(name: &str) -> String {
    let text: Vec<char> = name.chars().collect();
    let mut out = String::new();
    let mut in_word = false;
    for (i, &c) in text.iter().enumerate() {
        if c == '_' {
            if !out.is_empty() && !out.ends_with(' ') {
                out.push(' ');
            }
            in_word = false;
            continue;
        }
        if (c.is_uppercase() && in_word) || number_starts_a_word(&text, i) {
            out.push(' ');
        }
        if is_code(&text[i..]) && !(i > 0 && text[i - 1].is_ascii_uppercase()) {
            out.push(c);
        } else {
            out.extend(c.to_lowercase());
        }
        in_word = c.is_alphanumeric();
    }
    capital(out.trim())
}

/// The words of a name, with a space between them.
fn words(name: &str, separators: &[char]) -> Vec<char> {
    let text: Vec<char> = name.chars().map(|c| if separators.contains(&c) { ' ' } else { c }).collect();
    let mut out: Vec<char> = Vec::new();
    for (i, &c) in text.iter().enumerate() {
        if i > 0 {
            let before = text[i - 1];
            let next_lower = text.get(i + 1).is_some_and(char::is_ascii_lowercase);
            let boundary = (before.is_ascii_uppercase() && c.is_ascii_uppercase() && next_lower)
                || (!before.is_ascii_uppercase() && c.is_ascii_uppercase())
                || (before.is_ascii_alphabetic() && !c.is_ascii_alphanumeric())
                || number_starts_a_word(&text, i);
            if boundary && out.last() != Some(&' ') {
                out.push(' ');
            }
        }
        if c != ' ' || out.last() != Some(&' ') {
            out.push(c);
        }
    }
    out
}

/// `OUT_OF_STOCK`, `OutOfStock`, `out-of-stock` → `Out of stock`.
pub fn humanize_constant(name: &str) -> String {
    let words: String = words(name, &['.', '_', '-']).into_iter().collect();
    let shown = words.split(' ').map(|w| {
        let chars: Vec<char> = w.chars().collect();
        let code = is_code(&chars) && chars[1..].iter().all(char::is_ascii_digit);
        if code { w.to_string() } else { w.to_lowercase() }
    });
    let out = shown.collect::<Vec<_>>().join(" ");
    if out.chars().count() > 1 { capital(&out) } else { out }
}

/// `Save draft` → `saveDraft`: the id of a button that has only a label.
pub fn label_id(label: &str) -> String {
    let words = words(label, &['.']).into_iter().collect::<String>().to_lowercase();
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
        assert_eq!(humanize("PageHeader"), "Page header");
        assert_eq!(humanize("Order2Page"), "Order 2 page");
        assert_eq!(humanize("tasksV2"), "Tasks V2");
        assert_eq!(humanize("s3Bucket"), "S3 bucket");
        assert_eq!(humanize("line1"), "Line 1");
        assert_eq!(humanize_constant("TasksV2"), "Tasks V2");
        assert_eq!(humanize_constant("ROOM1"), "Room 1");
        assert_eq!(humanize_constant("S3Bucket"), "S3 bucket");
        assert_eq!(humanize_constant("OUT_OF_STOCK"), "Out of stock");
        assert_eq!(humanize_constant("OutOfStock"), "Out of stock");
        assert_eq!(humanize_constant("S"), "s");
        assert_eq!(label_id("Save draft"), "saveDraft");
        assert_eq!(label_id("Go home.now"), "goHomeNow");
        assert_eq!(action_id("split_line"), "splitLine");
        assert_eq!(action_id("splitLine"), "splitLine");
    }
}
