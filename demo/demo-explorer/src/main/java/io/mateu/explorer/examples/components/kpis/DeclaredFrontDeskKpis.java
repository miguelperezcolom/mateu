package io.mateu.explorer.examples.components.kpis;

import io.mateu.uidl.annotations.KPI;
import io.mateu.uidl.annotations.Title;

/** Each field contributes one figure to the page header. */
@Title("Front desk")
public class DeclaredFrontDeskKpis {

  @KPI
  public String arrivals = "42";

  @KPI
  public String inHouse = "196 guests";

  @KPI
  public String roomRevenue = "€ 184,320";
}
