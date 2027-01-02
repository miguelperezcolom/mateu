// Select a fiscal year and one of forty hotels in the application header.
using Mateu.Dtos;
using Mateu.Uidl;

public enum FiscalYear { FY2025, FY2026, FY2027 }

[App("App context demo")]
public class AppContextDemoApp
{
    [AppContext("Year", DefaultValue = "FY2026")] public FiscalYear FiscalYear { get; set; }

    [AppContext("Hotel")]
    public IEnumerable<OptionDto> Hotel()
    {
        string[] cities = ["Palma", "Madrid", "Lisbon", "Paris", "Rome", "Berlin"];
        return Enumerable.Range(1, 40).Select(i => new OptionDto($"H{i}", $"Hotel {cities[i % 6]} {i}"));
    }

    [MenuItem("Bookings")] public BookingsToday Bookings() => new();
}

[UI("bookings"), Title("Bookings today")]
public class BookingsToday
{
    [PlainText] public string Hotel { get; set; } = "${appState.hotel}";
    [PlainText] public string Year { get; set; } = "${appState.fiscalYear}";
}
