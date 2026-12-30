// The overline dates the offer and the subtitle explains when it applies.
import { HeroSection, ui } from "@mateu-io/server";

@ui("winter-offer")
export class WinterOffer {
  component() {
    return new HeroSection({
      overline: "Winter 2026",
      title: "Stay three nights, pay two",
      subtitle: "Every weekend from December to February",
      centered: true,
    });
  }
}
