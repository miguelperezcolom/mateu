// Display the business date and arrivals in the front desk header.
using Mateu.Uidl;
using Mateu.Dtos;

[App("Live header values demo", LiveUpdates = true)]
public class LiveHeaderDemoApp : IHeaderValuesSupplier
{
    [MenuItem("Front desk")] public FrontDesk Desk() => new();

    public IReadOnlyList<HeaderValue> HeaderValues() =>
    [
        new("businessDate", "Business date", LiveHeaderValues.Current.GetValueOrDefault("businessDate", "2026-11-08")),
        new("arrivals", "Arrivals", LiveHeaderValues.Current.GetValueOrDefault("arrivals", "12"))
    ];
}

[UI("front-desk")]
public class FrontDesk
{
    [Button("Close the day")]
    public Message CloseTheDay()
    {
        var date = DateOnly.Parse(LiveHeaderValues.Current.GetValueOrDefault("businessDate", "2026-11-08"));
        var next = date.AddDays(1).ToString("yyyy-MM-dd");
        LiveHeaderValues.Publish("businessDate", next);
        return new($"Day closed — the business date is now {next}", MessageVariant.Success);
    }

    [Button("One more arrival")]
    public Message OneMoreArrival()
    {
        var arrivals = int.Parse(LiveHeaderValues.Current.GetValueOrDefault("arrivals", "12"));
        LiveHeaderValues.Publish("arrivals", (arrivals + 1).ToString());
        return new("Arrival registered");
    }

    [Button("Only in this browser")]
    public UICommandDto OnlyInThisBrowser() => UICommandDto.UpdateHeaderValue("arrivals", "?? (only this browser)");
}
