// Each field contributes one figure to the page header.
using Mateu.Uidl;

[UI("front-desk-kpis"), Title("Front desk")]
public class FrontDeskKpis
{
    [Kpi("Arrivals")]
    public string Arrivals { get; set; } = "42";

    [Kpi("In house")]
    public string InHouse { get; set; } = "196 guests";

    [Kpi("Room revenue")]
    public string RoomRevenue { get; set; } = "€ 184,320";
}
