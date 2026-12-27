fn main() -> Result<(), Box<dyn std::error::Error>> {
    let schema = serde_json::from_str(&std::fs::read_to_string(wire_gen::schema_path())?)?;
    std::fs::write(wire_gen::output_path(), wire_gen::generate(&schema))?;
    println!("wrote {}", wire_gen::output_path().display());
    Ok(())
}
