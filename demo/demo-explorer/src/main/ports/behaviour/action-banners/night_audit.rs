// Replace previous findings or append the next one.
use mateu::prelude::*;

#[ui("/night-audit", title = "Night audit")]
pub struct NightAudit {
    checks: i64,
}

impl Default for NightAudit {
    fn default() -> Self {
        Self {
            checks: 0,
        }
    }
}

#[actions]
impl NightAudit {
    #[button("Run audit (replace)")]
    fn audit(&self) -> PageBanner {
        PageBanner::new("SUCCESS", "Audit passed").description("All 214 folios balance.")
    }

    #[button("Add a finding (append)")]
    fn finding(&mut self) -> Effect {
        self.checks += 1;
        let finding = PageBanner::new("WARNING", format!("Finding {}", self.checks))
            .description(format!("Folio {} is open.", 1000 + self.checks));
        Effect::Banners { banners: vec![finding], append: true }
    }
}
