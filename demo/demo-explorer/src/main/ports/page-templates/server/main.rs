// Place the five model modules next to main.rs and run from the demo directory.
use mateu::prelude::*;
mod new_artwork;
mod artist_record;
mod smk_museum;
mod loan_request;
mod water_lilies;

#[tokio::main(flavor = "current_thread")]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let app = Mateu::new()
        .page::<new_artwork::NewArtwork>()
        .page::<artist_record::ArtistRecord>()
        .page::<smk_museum::SmkMuseum>()
        .page::<loan_request::LoanRequest>()
        .page::<water_lilies::WaterLilies>()
        .definitions("target/template-servers/rust")
        .build()?;
    mateu::axum::serve_at(app, "127.0.0.1:8594").await?;
    Ok(())
}
