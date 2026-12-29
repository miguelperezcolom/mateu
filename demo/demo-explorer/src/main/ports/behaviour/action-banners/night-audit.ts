// Replace previous findings or append the next one.
import { PageBanner, PageBanners, button, title, ui } from "@mateu-io/server";

@ui("night-audit")
@title("Night audit")
export class NightAudit {
  checks = 0;

  @button("Run audit (replace)")
  audit() { return new PageBanner("SUCCESS", "Audit passed", "All 214 folios balance."); }

  @button("Add a finding (append)")
  finding() {
    this.checks++;
    return PageBanners.append(new PageBanner("WARNING", "Finding " + this.checks,
      "Folio " + (1000 + this.checks) + " is open."));
  }
}
