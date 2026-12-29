// Use a date in the URL so the next day can be bookmarked.
using Mateu.Core;
using Mateu.Uidl;

public class DayPlan : ITitleSupplier
{
    [ReadOnly] public string Date { get; set; } = "2026-12-20";
    [ReadOnly] public string Arrivals { get; set; } = "2 arrivals";

    public string Title()
    {
        Arrivals = $"{DateOnly.Parse(Date).Day % 5 + 2} arrivals";
        return $"Plan for {Date}";
    }

    [Button("‹ Previous day")] public FlowStep Previous() => Move(-1);
    [Button("Next day ›")] public FlowStep Next() => Move(1);

    Navigate Move(int days) => new("/x/behaviour/deep-links/days/" + DateOnly.Parse(Date).AddDays(days).ToString("yyyy-MM-dd"));
}

public class DayRoutes : IRouteEntrySupplier
{
    public IReadOnlyList<RouteEntry> Routes() =>
        [RouteEntry.Of("x/behaviour/deep-links/days/:date", typeof(DayPlan).FullName)];
}
