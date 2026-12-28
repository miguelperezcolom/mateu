//! The subset of the browser's expressions the server re-checks: what says when a button is enabled.
//!
//! The answers are those of the renderers' own evaluator (`conformance/client/enabled-when.json`). An expression
//! outside the subset does not parse: then only the browser decides.

use serde_json::{Map, Number, Value};

/// A JavaScript value; `None` is `undefined`.
type Js = Option<Value>;
type Answer = Result<Js, String>;

const MAX_DEPTH: usize = 64;

#[derive(Debug, Clone)]
enum Node {
    Literal(Js),
    Name(String),
    Member(Box<Node>, Box<Node>, bool),
    Call(Box<Node>, Vec<Node>),
    Unary(&'static str, Box<Node>),
    Binary(&'static str, Box<Node>, Box<Node>),
    Choice(Box<Node>, Box<Node>, Box<Node>),
    List(Vec<Node>),
    /// Where a `?.` that finds nothing ends the whole chain.
    Chain(Box<Node>),
}

#[derive(Debug, Clone, PartialEq)]
enum Token {
    Number(f64),
    Text(String),
    Name(String),
    Sign(&'static str),
}

const SIGNS: &[&str] =
    &["===", "!==", "==", "!=", "<=", ">=", "&&", "||", "??", "?.", "(", ")", "[", "]", ",", "<", ">", "+", "-", "*", "/", "%", "!", "?", ":", "."];

fn tokens(source: &str) -> Result<Vec<Token>, String> {
    let mut out = vec![];
    let mut rest = source;
    while let Some(c) = rest.chars().next() {
        if c.is_whitespace() {
            rest = &rest[c.len_utf8()..];
        } else if c.is_ascii_digit() {
            let end = rest.find(|c: char| !(c.is_ascii_digit() || c == '.')).unwrap_or(rest.len());
            out.push(Token::Number(rest[..end].parse().map_err(|_| "a number")?));
            rest = &rest[end..];
        } else if c == '\'' || c == '"' {
            let mut text = String::new();
            let mut chars = rest[1..].char_indices();
            loop {
                match chars.next() {
                    Some((i, end)) if end == c => {
                        rest = &rest[i + 2..];
                        break;
                    }
                    Some((_, '\\')) => match chars.next().map(|(_, c)| c) {
                        Some('n') => text.push('\n'),
                        Some('t') => text.push('\t'),
                        Some(c) if !matches!(c, 'x' | 'u' | '0' | 'b' | 'f' | 'v' | 'r') => text.push(c),
                        _ => return Err("an escape".into()),
                    },
                    Some((_, c)) => text.push(c),
                    None => return Err("an open text".into()),
                }
            }
            out.push(Token::Text(text));
        } else if c.is_alphabetic() || c == '_' || c == '$' {
            let end = rest.find(|c: char| !(c.is_alphanumeric() || c == '_' || c == '$')).unwrap_or(rest.len());
            out.push(Token::Name(rest[..end].into()));
            rest = &rest[end..];
        } else {
            let sign = SIGNS.iter().find(|s| rest.starts_with(**s)).ok_or("a sign")?;
            // `a?.5:1` is a choice
            let sign = if *sign == "?." && rest[2..].starts_with(|c: char| c.is_ascii_digit()) { "?" } else { sign };
            let next = &rest[sign.len()..];
            if matches!(sign, "=" | "&&" | "||" | "??" | "+" | "-" | "*" | "/" | "%") && next.starts_with('=')
                || (sign == "+" && next.starts_with('+'))
                || (sign == "-" && next.starts_with('-'))
            {
                return Err("an assignment".into());
            }
            out.push(Token::Sign(sign));
            rest = next;
        }
    }
    Ok(out)
}

struct Parser {
    tokens: Vec<Token>,
    at: usize,
    depth: usize,
}

/// From the loosest to the tightest; `??` does not mix with `&&` and `||` in JavaScript, and here it does.
const LEVELS: &[&[&str]] = &[&["??"], &["||"], &["&&"], &["===", "!==", "==", "!="], &["<=", ">=", "<", ">"], &["+", "-"], &["*", "/", "%"]];

impl Parser {
    fn eat(&mut self, signs: &[&'static str]) -> Option<&'static str> {
        match self.tokens.get(self.at) {
            Some(Token::Sign(s)) if signs.contains(s) => {
                self.at += 1;
                Some(s)
            }
            _ => None,
        }
    }
    fn expect(&mut self, sign: &'static str) -> Result<(), String> {
        self.eat(&[sign]).map(|_| ()).ok_or(format!("expected {sign}"))
    }
    fn expression(&mut self) -> Result<Node, String> {
        self.depth += 1;
        if self.depth > MAX_DEPTH {
            return Err("too deep".into());
        }
        let condition = self.level(0)?;
        let out = if self.eat(&["?"]).is_some() {
            let yes = self.expression()?;
            self.expect(":")?;
            Node::Choice(condition.into(), yes.into(), self.expression()?.into())
        } else {
            condition
        };
        self.depth -= 1;
        Ok(out)
    }
    fn level(&mut self, level: usize) -> Result<Node, String> {
        let Some(signs) = LEVELS.get(level) else { return self.unary() };
        let mut left = self.level(level + 1)?;
        while let Some(sign) = self.eat(signs) {
            left = Node::Binary(sign, left.into(), self.level(level + 1)?.into());
        }
        Ok(left)
    }
    fn unary(&mut self) -> Result<Node, String> {
        let mut signs = vec![];
        while let Some(sign) = self.eat(&["!", "-", "+"]) {
            signs.push(sign);
            if signs.len() > MAX_DEPTH {
                return Err("too deep".into());
            }
        }
        let value = self.postfix()?;
        Ok(signs.into_iter().rev().fold(value, |v, sign| Node::Unary(sign, v.into())))
    }
    fn postfix(&mut self) -> Result<Node, String> {
        let mut node = self.primary()?;
        let mut chained = false;
        for _ in 0..MAX_DEPTH {
            let Some(sign) = self.eat(&[".", "?.", "[", "("]) else {
                return Ok(if chained { Node::Chain(node.into()) } else { node });
            };
            let optional = sign == "?.";
            chained |= optional;
            let sign = if optional { self.eat(&["[", "("]).unwrap_or(".") } else { sign };
            node = match sign {
                "[" => {
                    let key = self.expression()?;
                    self.expect("]")?;
                    Node::Member(node.into(), key.into(), optional)
                }
                "(" => Node::Call(node.into(), self.list(")")?),
                _ => match self.tokens.get(self.at) {
                    Some(Token::Name(name)) => {
                        let key = Node::Literal(Some(name.as_str().into()));
                        self.at += 1;
                        Node::Member(node.into(), key.into(), optional)
                    }
                    _ => return Err("expected a member".into()),
                },
            };
        }
        Err("too deep".into())
    }
    fn list(&mut self, end: &'static str) -> Result<Vec<Node>, String> {
        let mut out = vec![];
        while self.eat(&[end]).is_none() {
            out.push(self.expression()?);
            if self.eat(&[","]).is_none() {
                self.expect(end)?;
                break;
            }
        }
        Ok(out)
    }
    fn primary(&mut self) -> Result<Node, String> {
        let token = self.tokens.get(self.at).cloned().ok_or("an unfinished expression")?;
        self.at += 1;
        Ok(match token {
            Token::Number(n) => Node::Literal(Some(of_number(n))),
            Token::Text(text) => Node::Literal(Some(text.into())),
            Token::Name(name) => match name.as_str() {
                "true" => Node::Literal(Some(true.into())),
                "false" => Node::Literal(Some(false.into())),
                "null" => Node::Literal(Some(Value::Null)),
                "undefined" => Node::Literal(None),
                "typeof" | "new" | "in" | "instanceof" | "void" | "delete" | "function" | "await" | "this" => return Err("a keyword".into()),
                _ => Node::Name(name),
            },
            Token::Sign("(") => {
                let inside = self.expression()?;
                self.expect(")")?;
                inside
            }
            Token::Sign("[") => Node::List(self.list("]")?),
            Token::Sign(sign) => return Err(format!("unexpected {sign}")),
        })
    }
}

/// A parsed expression, ready to be evaluated.
#[derive(Debug, Clone)]
pub struct Expression(Node);

impl Expression {
    pub fn parse(source: &str) -> Result<Self, String> {
        let mut parser = Parser { tokens: tokens(source)?, at: 0, depth: 0 };
        let node = parser.expression()?;
        if parser.at == parser.tokens.len() { Ok(Self(node)) } else { Err("something after the expression".into()) }
    }

    /// Whether it holds; an error where the browser's would throw.
    pub fn holds(&self, scope: &Map<String, Value>) -> Result<bool, String> {
        evaluate(&self.0, scope).map(|v| truthy(&v))
    }

    /// Its value as text; nothing for null and undefined.
    pub fn text(&self, scope: &Map<String, Value>) -> Result<String, String> {
        evaluate(&self.0, scope).map(|v| match v {
            None | Some(Value::Null) => String::new(),
            v => text(&v),
        })
    }
}

const SKIP: &str = "\0nothing here";

fn evaluate(node: &Node, scope: &Map<String, Value>) -> Answer {
    match node {
        Node::Literal(value) => Ok(value.clone()),
        Node::Name(name) => scope.get(name).cloned().map(Some).ok_or(format!("{name} is not defined")),
        Node::List(items) => items.iter().map(|i| evaluate(i, scope).map(Option::unwrap_or_default)).collect::<Result<Vec<_>, _>>().map(|l| Some(l.into())),
        Node::Chain(inner) => match evaluate(inner, scope) {
            Err(e) if e == SKIP => Ok(None),
            answer => answer,
        },
        Node::Member(object, key, optional) => {
            let object = evaluate(object, scope)?;
            if matches!(object, None | Some(Value::Null)) {
                return if *optional { Err(SKIP.into()) } else { Err(format!("cannot read a member of {}", text(&object))) };
            }
            Ok(member(&object, &evaluate(key, scope)?))
        }
        Node::Call(function, arguments) => {
            let arguments = |scope| arguments.iter().map(|a| evaluate(a, scope)).collect::<Result<Vec<_>, _>>();
            match &**function {
                Node::Member(object, key, optional) => {
                    let name = text(&evaluate(key, scope)?);
                    if matches!(&**object, Node::Name(n) if n == "Math") {
                        return math(&name, &arguments(scope)?);
                    }
                    let object = evaluate(object, scope)?;
                    match object {
                        None | Some(Value::Null) if *optional => Err(SKIP.into()),
                        None | Some(Value::Null) => Err(format!("cannot read {name} of {}", text(&object))),
                        Some(object) => method(&object, &name, &arguments(scope)?),
                    }
                }
                Node::Name(name) => {
                    let arguments = arguments(scope)?;
                    let first = arguments.first().cloned().flatten();
                    match name.as_str() {
                        "Number" => Ok(Some(of_number(number(&first)))),
                        "String" => Ok(Some(text(&first).into())),
                        "Boolean" => Ok(Some(truthy(&first).into())),
                        _ => Err(format!("{name} is not a function")),
                    }
                }
                _ => Err("not a function".into()),
            }
        }
        Node::Unary(sign, value) => {
            let value = evaluate(value, scope)?;
            Ok(Some(match *sign {
                "!" => (!truthy(&value)).into(),
                "-" => of_number(-number(&value)),
                _ => of_number(number(&value)),
            }))
        }
        Node::Choice(condition, yes, no) => evaluate(if truthy(&evaluate(condition, scope)?) { yes } else { no }, scope),
        Node::Binary(sign, left, right) => {
            let left = evaluate(left, scope)?;
            match *sign {
                "&&" if !truthy(&left) => return Ok(left),
                "||" if truthy(&left) => return Ok(left),
                "??" if !matches!(left, None | Some(Value::Null)) => return Ok(left),
                "&&" | "||" | "??" => return evaluate(right, scope),
                _ => {}
            }
            let right = evaluate(right, scope)?;
            Ok(Some(match *sign {
                "===" => strictly_equal(&left, &right).into(),
                "!==" => (!strictly_equal(&left, &right)).into(),
                "==" => loosely_equal(&left, &right).into(),
                "!=" => (!loosely_equal(&left, &right)).into(),
                "<" => less(&left, &right, |o| o.is_lt()).into(),
                ">" => less(&left, &right, |o| o.is_gt()).into(),
                "<=" => less(&left, &right, |o| o.is_le()).into(),
                ">=" => less(&left, &right, |o| o.is_ge()).into(),
                "+" if is_text(&primitive(&left)) || is_text(&primitive(&right)) => (text(&left) + &text(&right)).into(),
                "+" => of_number(number(&left) + number(&right)),
                "-" => of_number(number(&left) - number(&right)),
                "*" => of_number(number(&left) * number(&right)),
                "/" => of_number(number(&left) / number(&right)),
                _ => of_number(number(&left) % number(&right)),
            }))
        }
    }
}

/// JSON has no NaN nor infinity: a text no data has stands for them.
const NOT_A_NUMBER: &str = "\0NaN";

fn of_number(n: f64) -> Value {
    if n.fract() == 0.0 && n.abs() < 9e15 { Value::from(n as i64) } else { Number::from_f64(n).map_or(NOT_A_NUMBER.into(), Value::Number) }
}

fn is_nan(value: &Js) -> bool {
    matches!(value, Some(Value::String(s)) if s == NOT_A_NUMBER)
}

fn is_text(value: &Js) -> bool {
    matches!(value, Some(Value::String(s)) if s != NOT_A_NUMBER)
}

fn truthy(value: &Js) -> bool {
    match value {
        None | Some(Value::Null) => false,
        Some(Value::Bool(b)) => *b,
        Some(Value::Number(n)) => n.as_f64() != Some(0.0),
        Some(Value::String(s)) => !s.is_empty() && !is_nan(value),
        Some(_) => true,
    }
}

fn text(value: &Js) -> String {
    match value {
        None => "undefined".into(),
        Some(Value::Null) => "null".into(),
        Some(Value::String(s)) if s == NOT_A_NUMBER => "NaN".into(),
        Some(Value::String(s)) => s.clone(),
        Some(Value::Array(items)) => items.iter().map(|v| if v.is_null() { String::new() } else { text(&Some(v.clone())) }).collect::<Vec<_>>().join(","),
        Some(Value::Object(_)) => "[object Object]".into(),
        Some(Value::Number(n)) => n.as_f64().map_or(n.to_string(), |f| of_number(f).to_string()),
        Some(v) => v.to_string(),
    }
}

/// Lists and objects take part in sums and comparisons as their text.
fn primitive(value: &Js) -> Js {
    match value {
        Some(Value::Array(_) | Value::Object(_)) => Some(text(value).into()),
        _ => value.clone(),
    }
}

fn number(value: &Js) -> f64 {
    match primitive(value) {
        None => f64::NAN,
        Some(Value::Null) => 0.0,
        Some(Value::Bool(b)) => f64::from(u8::from(b)),
        Some(Value::Number(n)) => n.as_f64().unwrap_or(f64::NAN),
        Some(Value::String(s)) if s.trim().is_empty() => 0.0,
        Some(Value::String(s)) if s.trim().starts_with(|c: char| c.is_ascii_digit() || matches!(c, '.' | '-' | '+')) => s.trim().parse().unwrap_or(f64::NAN),
        _ => f64::NAN,
    }
}

fn strictly_equal(a: &Js, b: &Js) -> bool {
    match (a, b) {
        (Some(Value::Number(x)), Some(Value::Number(y))) => x.as_f64() == y.as_f64(),
        // two lists or two objects are the same only when they are one, and these are copies
        (Some(Value::Array(_) | Value::Object(_)), _) => false,
        _ => !is_nan(a) && a == b,
    }
}

fn loosely_equal(a: &Js, b: &Js) -> bool {
    let nothing = |v: &Js| matches!(v, None | Some(Value::Null));
    let compound = |v: &Js| matches!(v, Some(Value::Array(_) | Value::Object(_)));
    if nothing(a) || nothing(b) {
        return nothing(a) && nothing(b);
    }
    if compound(a) && compound(b) || is_nan(a) || is_nan(b) {
        return false;
    }
    let (a, b) = (primitive(a), primitive(b));
    if is_text(&a) && is_text(&b) { a == b } else { number(&a) == number(&b) }
}

fn less(a: &Js, b: &Js, accept: impl Fn(std::cmp::Ordering) -> bool) -> bool {
    let (a, b) = (primitive(a), primitive(b));
    if is_text(&a) && is_text(&b) {
        return accept(text(&a).encode_utf16().cmp(text(&b).encode_utf16()));
    }
    number(&a).partial_cmp(&number(&b)).is_some_and(accept)
}

fn member(object: &Js, key: &Js) -> Js {
    let key = text(key);
    match object {
        Some(Value::Object(members)) => members.get(&key).cloned(),
        Some(Value::Array(items)) if key == "length" => Some(items.len().into()),
        Some(Value::Array(items)) => items.get(key.parse::<usize>().ok()?).cloned(),
        Some(Value::String(s)) if !is_nan(object) => match key.as_str() {
            "length" => Some(s.encode_utf16().count().into()),
            _ => s.chars().nth(key.parse().ok()?).map(|c| c.to_string().into()),
        },
        _ => None,
    }
}

fn method(object: &Value, name: &str, arguments: &[Js]) -> Answer {
    let first = arguments.first().cloned().flatten();
    let of = |v: Value| Ok(Some(v));
    match object {
        Value::String(s) if s != NOT_A_NUMBER => {
            let sought = text(&first);
            match name {
                "trim" => of(s.trim().into()),
                "toUpperCase" => of(s.to_uppercase().into()),
                "toLowerCase" => of(s.to_lowercase().into()),
                "includes" => of(s.contains(&sought).into()),
                "startsWith" => of(s.starts_with(&sought).into()),
                "endsWith" => of(s.ends_with(&sought).into()),
                "toString" => of(s.as_str().into()),
                _ => Err(format!("{name} is not a function")),
            }
        }
        Value::Array(items) => match name {
            "includes" => of(items.iter().any(|i| strictly_equal(&Some(i.clone()), &first)).into()),
            "join" => of(items.iter().map(|i| text(&Some(i.clone()))).collect::<Vec<_>>().join(first.as_ref().and_then(Value::as_str).unwrap_or(",")).into()),
            _ => Err(format!("{name} is not a function")),
        },
        Value::Number(n) => match name {
            "toFixed" => {
                let digits = first.as_ref().and_then(Value::as_u64).unwrap_or(0).min(100) as usize;
                of(format!("{:.digits$}", n.as_f64().unwrap_or(f64::NAN)).into())
            }
            "toString" => of(text(&Some(object.clone())).into()),
            _ => Err(format!("{name} is not a function")),
        },
        _ => Err(format!("{name} is not a function")),
    }
}

fn math(name: &str, arguments: &[Js]) -> Answer {
    let mut numbers = arguments.iter().map(number);
    let any_nan = arguments.iter().any(|a| number(a).is_nan());
    let one = numbers.next().unwrap_or(f64::NAN);
    Ok(Some(of_number(match name {
        "max" | "min" if any_nan => f64::NAN,
        "max" => numbers.fold(one, f64::max),
        "min" => numbers.fold(one, f64::min),
        "abs" => one.abs(),
        "floor" => one.floor(),
        "ceil" => one.ceil(),
        "round" => (one + 0.5).floor(),
        _ => return Err(format!("Math.{name} is not a function")),
    })))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    /// What the renderers' evaluator says, case by case.
    #[test]
    fn answers_what_the_browser_does() {
        let file = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../conformance/client/enabled-when.json");
        let shared: Value = serde_json::from_str(&std::fs::read_to_string(file).unwrap()).unwrap();
        let mut wrong = vec![];
        for case in shared["cases"].as_array().unwrap() {
            let (field, source) = (case["field"].as_str().unwrap(), case["enabledWhen"].as_str().unwrap());
            for (name, enabled) in case["enabled"].as_object().unwrap() {
                let mut state = json!({"limit": 2});
                if name != "missing" {
                    state[field] = shared["values"][field][name].clone();
                }
                let scope = json!({"state": state});
                let answer = Expression::parse(source).unwrap().holds(scope.as_object().unwrap()).map_or(json!("error"), Value::from);
                if answer != *enabled {
                    wrong.push(format!("{source} over {name}: {answer}, not {enabled}"));
                }
            }
        }
        assert!(wrong.is_empty(), "{wrong:#?}");
    }

    #[test]
    fn what_is_outside_the_subset_does_not_parse() {
        let deep = "(".repeat(5000) + "1";
        for source in ["a = 1", "a++", "x => x", "/a/.test(b)", "`a`", "typeof a", "a b", "", "'open", &deep, &"!".repeat(5000)] {
            assert!(Expression::parse(source).is_err(), "{source}");
        }
    }
}
