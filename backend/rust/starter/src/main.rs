//! cargo run                                        → the API on http://localhost:8080
//! MATEU_UI=mateu-vaadin-<version>.jar cargo run    → and the web page

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let port = std::env::var("PORT").unwrap_or_else(|_| "8080".into());
    println!("Mateu app on http://localhost:{port}");
    mateu::axum::serve_at(mateu_starter_rust::app()?, &format!("127.0.0.1:{port}")).await?;
    Ok(())
}
