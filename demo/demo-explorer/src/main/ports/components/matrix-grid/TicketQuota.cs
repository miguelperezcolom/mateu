// Keep the seven daily quotas in one text field between actions.
using System.Text.Json;
using Mateu.Dtos;
using Mateu.Uidl;

[UI("ticket-quota")]
public class TicketQuota : IComponentTreeSupplier
{
    static readonly DateOnly From = new(2026, 11, 9);
    static readonly int[] Sold = [120, 95, 140, 180, 210, 260, 240];

    public string Quota { get; set; } = "250,250,250,250,250,250,250";

    public IComponent Component()
    {
        var days = Enumerable.Range(0, Sold.Length).Select(i => From.AddDays(i)).ToList();
        var quotas = Quota.Split(',').Select(int.Parse).ToArray();
        int QuotaOf(DateOnly d) => quotas[d.DayNumber - From.DayNumber];
        return new MatrixGrid
        {
            RowHeaderLabel = "Timed entry · 10:00",
            Columns = days.Select(d => new MatrixColumn(d.ToString("yyyy-MM-dd"), d.Day.ToString()) { Group = "November" }).ToList(),
            Sections =
            [
                new MatrixSection
                {
                    Id = "tickets", Title = "Tickets",
                    Rows =
                    [
                        new MatrixRow("quota", "Quota") { Editable = true, Cells = days.Select(d => MatrixCell.Of(QuotaOf(d))).ToList() },
                        new MatrixRow("sold", "Sold") { Cells = Sold.Select(s => new MatrixCell(s.ToString()) { Link = true }).ToList() },
                        new MatrixRow("left", "Left") { Emphasis = true, Cells = days.Select((d, i) => MatrixCell.Of(QuotaOf(d) - Sold[i])).ToList() },
                    ],
                },
            ],
            EditActionId = "quotaEdited",
            CellActionId = "cellClicked",
        };
    }

    static string? P(RunActionRqDto rq, string key) =>
        rq.Parameters.TryGetValue(key, out var v) && v is JsonElement e ? e.ToString() : null;

    [Action]
    public object QuotaEdited(RunActionRqDto rq)
    {
        var index = DateOnly.Parse(P(rq, "_columnId")!).DayNumber - From.DayNumber;
        var quotas = Quota.Split(',');
        if (index < 0 || index >= quotas.Length) return new Message("Unknown day");
        quotas[index] = int.Parse(P(rq, "_value")!).ToString();
        Quota = string.Join(",", quotas);
        return this;
    }

    [Action]
    public Message CellClicked(RunActionRqDto rq) => new($"{P(rq, "_value")} tickets sold on {P(rq, "_columnId")}");
}
