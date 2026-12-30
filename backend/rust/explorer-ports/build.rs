//! Rust cannot find modules by itself: this lists the examples (demo/demo-explorer/src/main/ports/**/*.rs) for
//! src/lib.rs. An example is a page (`#[ui]`), a check of a screen written in YAML (`#[tokio::test]`) or a server
//! (`#[tokio::main]`), which is only compiled.

use std::fs;
use std::path::{Path, PathBuf};

fn rust_files(folder: &Path, found: &mut Vec<PathBuf>) {
    for entry in fs::read_dir(folder).unwrap() {
        let path = entry.unwrap().path();
        if path.is_dir() {
            rust_files(&path, found);
        } else if path.extension().is_some_and(|e| e == "rs") {
            found.push(path);
        }
    }
}

/// The route and the type of each `#[ui("route", …)] struct Type`.
fn pages(source: &str) -> Vec<(&str, &str)> {
    source
        .split("#[ui(\"")
        .skip(1)
        .map(|rest| {
            let (route, rest) = rest.split_once('"').unwrap();
            let of = rest.split_once("struct ").expect("a struct after #[ui]").1;
            (route, &of[..of.find(|c: char| !c.is_alphanumeric() && c != '_').unwrap()])
        })
        .collect()
}

fn main() {
    let demo = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../demo/demo-explorer").canonicalize().unwrap();
    let ports = demo.join("src/main/ports");
    println!("cargo::rerun-if-changed={}", ports.display());
    let out = PathBuf::from(std::env::var("OUT_DIR").unwrap());
    let mut files = vec![];
    rust_files(&ports, &mut files);
    files.sort();
    let (mut modules, mut cases) = (String::new(), String::new());
    for (i, file) in files.iter().enumerate() {
        let source = fs::read_to_string(file).unwrap();
        let about = file.strip_prefix(&ports).unwrap().display().to_string();
        let mut at = file.clone();
        // Those two are run from the demo's folder, and a server beside the modules it names.
        if source.contains("#[tokio::") {
            let mut text = source.replace(".definitions(\"", &format!(".definitions(\"{}/", demo.display()));
            for module in source.lines().filter_map(|l| l.strip_prefix("mod ")?.strip_suffix(';')) {
                let its = files.iter().find(|f| f.file_stem().is_some_and(|s| s == module)).unwrap_or_else(|| panic!("{about} names {module}"));
                text = text.replace(&format!("mod {module};"), &format!("#[path = {its:?}]\nmod {module};"));
            }
            at = out.join(format!("ex{i}.rs"));
            fs::write(&at, text).unwrap();
        }
        modules += &format!("/// {about}\n#[path = {at:?}]\nmod ex{i};\n");
        let pages = pages(&source);
        if pages.is_empty() {
            assert!(source.contains("#[tokio::"), "{about} declares no page");
            continue;
        }
        let mut app = String::from("Mateu::new()");
        for (_, page) in &pages {
            app += &format!(".page::<ex{i}::{page}>()");
        }
        let routes = file.with_file_name("specs").join("rust");
        if routes.is_dir() {
            app += &format!(".definitions({:?})", routes.display().to_string());
        }
        cases += &format!("({about:?}, || {app}, &{:?}),\n", pages.iter().map(|p| p.0).collect::<Vec<_>>());
    }
    fs::write(out.join("examples.rs"), format!("{modules}\n#[cfg(test)]\nconst PAGES: &[Example] = &[\n{cases}];\n")).unwrap();
}
