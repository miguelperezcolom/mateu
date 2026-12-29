// Each field contributes one figure to the page header.
import { kpi, title, ui } from "@mateu-io/server";

@ui("front-desk-kpis")
@title("Front desk")
export class FrontDeskKpis {
  @kpi("Arrivals") arrivals = "42";
  @kpi("In house") inHouse = "196 guests";
  @kpi("Room revenue") roomRevenue = "€ 184,320";
}
