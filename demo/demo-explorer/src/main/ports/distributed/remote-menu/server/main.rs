// Serve the federated console and its four remote menus.
use mateu::prelude::*;

#[tokio::main(flavor = "current_thread")]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let app = Mateu::new().definitions("src/main/ports/distributed/remote-menu/specs/ui").build()?;
    mateu::axum::serve_at(app, "127.0.0.1:8594").await?;
    Ok(())
}
