// The director is the root and the curator reports to her.
import { type ComponentProps, fluent, type wire, ui } from "@mateu-io/server";

const OrgChart = fluent<ComponentProps & Omit<wire.OrgChartDto, "type">>("OrgChart");

@ui("museum-staff")
export class MuseumStaff {
  component() {
    return new OrgChart({
      root: {
        id: "1", title: "Ada", subtitle: "Director",
        children: [{ id: "2", title: "Sam", subtitle: "Curator" }],
      },
    });
  }
}
