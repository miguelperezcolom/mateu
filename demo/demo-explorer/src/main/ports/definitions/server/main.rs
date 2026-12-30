// Serve the shared definitions from the demo directory.
use mateu::prelude::*;

#[tokio::main(flavor = "current_thread")]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let app = Mateu::new().definitions("src/main/resources/specs/ui").build()?;
    mateu::axum::serve_at(app, "127.0.0.1:8594").await?;
    Ok(())
}
