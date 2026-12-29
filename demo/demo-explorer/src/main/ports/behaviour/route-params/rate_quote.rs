// Bind both channel routes to one read-only quote and serve them from the demo directory.
use mateu::prelude::*;

#[ui("/quote", title = "Rate quote", read_only)]
pub struct RateQuote {
    hotel: String,
    currency: String,
    nights: i64,
    channel: String,
}

impl Default for RateQuote {
    fn default() -> Self {
        Self { hotel: String::new(), currency: "EUR".into(), nights: 1, channel: String::new() }
    }
}

#[tokio::main(flavor = "current_thread")]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let app = Mateu::new()
        .page::<RateQuote>()
        .definitions("src/main/ports/behaviour/route-params/specs/rust")
        .build()?;
    mateu::axum::serve_at(app, "127.0.0.1:8594").await?;
    Ok(())
}
