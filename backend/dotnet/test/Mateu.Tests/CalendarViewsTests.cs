using System.Text.Json;
using System.Text.Json.Serialization;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

/// <summary>A hotel's Property Calendar: all four views, a convention across the end of October
/// and a gala on 1 November, one labelled cell per date (the 30th is "danger") and clickable
/// dates.</summary>
[UI("property-calendar"), Title("Property calendar")]
public class PropertyCalendar : CalendarPage
{
    protected override DateOnly InitialMonth() => new(2026, 10, 28);

    protected override IReadOnlyList<CalendarView> Views() =>
        [CalendarView.Month, CalendarView.Week, CalendarView.Day, CalendarView.List];

    protected override IReadOnlyList<CalendarEvent> Events(DateOnly month) => month.Month == 10
        ?
        [
            new()
            {
                Id = "conv", Title = "Convention", Date = new DateOnly(2026, 10, 29),
                EndDate = new DateOnly(2026, 10, 31), StartTime = "09:00", EndTime = "18:00",
            },
        ]
        : [new() { Id = "gala", Title = "Gala", Date = new DateOnly(2026, 11, 1) }];

    protected override object? ActionOn(CalendarEvent ev) => $"/events/{ev.Id}";

    protected override IReadOnlyList<CalendarDay> Days(DateOnly from, DateOnly to)
    {
        var days = new List<CalendarDay>();
        for (var d = from; d <= to; d = d.AddDays(1))
            days.Add(new CalendarDay(d, $"Avail {d.Day}", d.Day == 30 ? "danger" : null));
        return days;
    }

    protected override bool DaysClickable => true;

    protected override object? ActionOnDay(DateOnly date) => $"/availability?date={date:yyyy-MM-dd}";
}

/// <summary>A restrictions calendar for rooms: the year at a glance, the next 30 days and the past
/// 14 — no day view, so a drill-down into a day shows its month. Two restrictions on the 12th of
/// every month, whose cell is "warning".</summary>
[UI("room-restrictions"), Title("Room restrictions")]
public class RoomRestrictions : CalendarPage
{
    public static readonly System.Collections.Concurrent.ConcurrentBag<DateOnly> Asked = [];

    protected override DateOnly InitialMonth() => new(2027, 3, 10);

    protected override IReadOnlyList<CalendarView> Views() =>
        [CalendarView.Year, CalendarView.Rolling, CalendarView.Past, CalendarView.Month];

    protected override int PastDays() => 14;

    protected override IReadOnlyList<CalendarEvent> Events(DateOnly month)
    {
        Asked.Add(month);
        var day = new DateOnly(month.Year, month.Month, 12);
        return
        [
            new() { Id = $"min-{month:yyyy-MM-dd}", Title = "Min stay 2", Date = day },
            new() { Id = $"cta-{month:yyyy-MM-dd}", Title = "Closed to arrival", Date = day },
        ];
    }

    protected override object? ActionOn(CalendarEvent ev) => $"/restrictions/{ev.Id}";

    protected override IReadOnlyList<CalendarDay> Days(DateOnly from, DateOnly to)
    {
        var days = new List<CalendarDay>();
        for (var d = from; d <= to; d = d.AddDays(1))
            days.Add(new CalendarDay(d, null, d.Day == 12 ? "warning" : null));
        return days;
    }
}

/// <summary>Calendar views (day, week, month, list), per-date cells and clickable dates — mirrors
/// Java's CalendarViewsSyncTest: the view switcher re-renders the period, the chevrons step by the
/// view, a week across two months asks both, and a date's cell runs its action with the date.</summary>
public class CalendarViewsTests
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.Never,
    };

    private static UIIncrementDto Run(string? actionId,
        Dictionary<string, object?>? state = null, Dictionary<string, object?>? parameters = null) =>
        Run(typeof(PropertyCalendar), "/property-calendar", actionId, state, parameters);

    private static UIIncrementDto Restrictions(string? actionId,
        Dictionary<string, object?>? state = null, Dictionary<string, object?>? parameters = null) =>
        Run(typeof(RoomRestrictions), "/room-restrictions", actionId, state, parameters);

    private static UIIncrementDto Run(Type page, string route, string? actionId,
        Dictionary<string, object?>? state, Dictionary<string, object?>? parameters) =>
        new SyncHandler(new MateuRegistry(page.Assembly)).Handle(new RunActionRqDto
        {
            Route = route, ActionId = actionId,
            ServerSideType = page.FullName, InitiatorComponentId = "cal_app",
            ComponentState = state ?? [], Parameters = parameters ?? [],
        });

    private static List<string?> Dates(JsonElement calendar, string member, string property) =>
        calendar.GetProperty(member).EnumerateArray().Select(e => e.GetProperty(property).GetString()).ToList();

    private static JsonElement Val(string json) => JsonDocument.Parse(json).RootElement;

    private static JsonElement Root(UIIncrementDto inc) =>
        JsonDocument.Parse(JsonSerializer.Serialize(inc, Json)).RootElement;

    /// <summary>Every JSON object carrying "type": <paramref name="type"/>, anywhere in the tree.</summary>
    private static List<JsonElement> Collect(JsonElement el, string type)
    {
        var found = new List<JsonElement>();
        void Walk(JsonElement e)
        {
            if (e.ValueKind == JsonValueKind.Object)
            {
                if (e.TryGetProperty("type", out var t) && t.ValueKind == JsonValueKind.String
                    && t.GetString() == type)
                    found.Add(e);
                foreach (var p in e.EnumerateObject()) Walk(p.Value);
            }
            else if (e.ValueKind == JsonValueKind.Array)
                foreach (var i in e.EnumerateArray()) Walk(i);
        }
        Walk(el);
        return found;
    }

    private static JsonElement CalendarOf(UIIncrementDto inc)
    {
        var calendars = Collect(Root(inc), "Calendar");
        Assert.Single(calendars);
        return calendars[0];
    }

    [Fact]
    public void Month_view_carries_its_days_the_clickable_dates_and_the_view_switcher()
    {
        var inc = Run(null);
        var calendar = CalendarOf(inc);
        Assert.Equal("month", calendar.GetProperty("view").GetString());
        Assert.Equal("openCalendarDay", calendar.GetProperty("dayActionId").GetString());
        var days = calendar.GetProperty("days");
        Assert.Equal(31, days.GetArrayLength());
        Assert.Equal("danger", days[29].GetProperty("tone").GetString());
        var ev = calendar.GetProperty("events")[0];
        Assert.Equal("2026-10-31", ev.GetProperty("endDate").GetString());
        Assert.Equal("09:00", ev.GetProperty("startTime").GetString());
        var labels = Collect(Root(inc), "Button")
            .Select(b => b.TryGetProperty("label", out var l) ? l.GetString() : null).ToList();
        Assert.Contains("Month", labels);
        Assert.Contains("Week", labels);
        Assert.Contains("Day", labels);
        Assert.Contains("List", labels);
    }

    [Fact]
    public void The_week_view_spans_two_months_and_asks_both()
    {
        var calendar = CalendarOf(Run("switchCalendarView",
            state: new() { ["month"] = Val("\"2026-10-28\"") },
            parameters: new() { ["_view"] = Val("\"week\"") }));
        Assert.Equal("week", calendar.GetProperty("view").GetString());
        // Mon 26 Oct → Sun 1 Nov: the October convention and the November gala
        Assert.Equal(["conv", "gala"],
            calendar.GetProperty("events").EnumerateArray().Select(e => e.GetProperty("id").GetString()));
        var days = calendar.GetProperty("days");
        Assert.Equal("2026-10-26", days[0].GetProperty("date").GetString());
        Assert.Equal(7, days.GetArrayLength());
    }

    [Fact]
    public void The_chevrons_step_by_the_view()
    {
        var calendar = CalendarOf(Run("nextCalendarMonth",
            state: new() { ["month"] = Val("\"2026-10-28\""), ["view"] = Val("\"day\"") }));
        Assert.Equal("day", calendar.GetProperty("view").GetString());
        Assert.Equal("2026-10-29", calendar.GetProperty("month").GetString());
        Assert.Equal(1, calendar.GetProperty("days").GetArrayLength());
    }

    [Fact]
    public void Clicking_a_date_runs_the_day_action()
    {
        var inc = Run("openCalendarDay",
            state: new() { ["month"] = Val("\"2026-10-28\"") },
            parameters: new() { ["_date"] = Val("\"2026-10-30\"") });
        var navigations = inc.Commands.Where(c => c.Type == "NavigateTo").ToList();
        Assert.Single(navigations);
        Assert.Equal("/availability?date=2026-10-30", (string?)navigations[0].Data);
    }

    [Fact]
    public void The_year_view_carries_the_whole_year_and_asks_every_month()
    {
        RoomRestrictions.Asked.Clear();
        var inc = Restrictions(null);
        var calendar = CalendarOf(inc);
        Assert.Equal("year", calendar.GetProperty("view").GetString());
        Assert.Equal("2027-03-10", calendar.GetProperty("month").GetString());
        var days = Dates(calendar, "days", "date");
        Assert.Equal(365, days.Count);
        Assert.Equal("2027-01-01", days[0]);
        Assert.Equal("2027-12-31", days[^1]);
        Assert.Equal(24, calendar.GetProperty("events").GetArrayLength());
        Assert.Contains(new DateOnly(2027, 1, 1), RoomRestrictions.Asked);
        Assert.Contains(new DateOnly(2027, 12, 1), RoomRestrictions.Asked);
        Assert.Equal(30, calendar.GetProperty("rollingDays").GetInt32());
        Assert.Equal(14, calendar.GetProperty("pastDays").GetInt32());
        Assert.Equal("switchCalendarView", calendar.GetProperty("viewActionId").GetString());
        var labels = Collect(Root(inc), "Button")
            .Select(b => b.TryGetProperty("label", out var l) ? l.GetString() : null).ToList();
        Assert.Contains("Year", labels);
        Assert.Contains("Next 30 days", labels);
        Assert.Contains("Past 14 days", labels);
        Assert.Contains("Month", labels);
    }

    [Fact]
    public void The_windows_default_to_thirty_days()
    {
        var calendar = CalendarOf(Run(null));
        Assert.Equal("switchCalendarView", calendar.GetProperty("viewActionId").GetString());
        Assert.Equal(30, calendar.GetProperty("rollingDays").GetInt32());
        Assert.Equal(30, calendar.GetProperty("pastDays").GetInt32());
    }

    [Fact]
    public void The_chevrons_step_a_year_in_the_year_view()
    {
        var calendar = CalendarOf(Restrictions("previousCalendarMonth",
            state: new() { ["month"] = Val("\"2027-03-10\""), ["view"] = Val("\"year\"") }));
        Assert.Equal("2026-03-10", calendar.GetProperty("month").GetString());
        Assert.Equal("2026-01-01", Dates(calendar, "days", "date")[0]);
    }

    [Fact]
    public void The_rolling_view_shows_the_next_days_and_steps_by_them()
    {
        var calendar = CalendarOf(Restrictions("switchCalendarView",
            state: new() { ["month"] = Val("\"2027-03-10\"") },
            parameters: new() { ["_view"] = Val("\"rolling\"") }));
        Assert.Equal("rolling", calendar.GetProperty("view").GetString());
        var days = Dates(calendar, "days", "date");
        Assert.Equal(30, days.Count);
        Assert.Equal("2027-03-10", days[0]);
        Assert.Equal("2027-04-08", days[^1]);
        // the March and April restrictions: two entries on the same day each
        Assert.Equal(["2027-03-12", "2027-03-12", "2027-04-12", "2027-04-12"],
            Dates(calendar, "events", "date"));
        var next = CalendarOf(Restrictions("nextCalendarMonth",
            state: new() { ["month"] = Val("\"2027-03-10\""), ["view"] = Val("\"rolling\"") }));
        Assert.Equal("2027-04-09", next.GetProperty("month").GetString());
    }

    [Fact]
    public void The_past_view_ends_on_the_anchor()
    {
        var calendar = CalendarOf(Restrictions("switchCalendarView",
            state: new() { ["month"] = Val("\"2027-03-10\"") },
            parameters: new() { ["_view"] = Val("\"past\"") }));
        Assert.Equal("past", calendar.GetProperty("view").GetString());
        var days = Dates(calendar, "days", "date");
        Assert.Equal(14, days.Count);
        Assert.Equal("2027-02-25", days[0]);
        Assert.Equal("2027-03-10", days[^1]);
        var previous = CalendarOf(Restrictions("previousCalendarMonth",
            state: new() { ["month"] = Val("\"2027-03-10\""), ["view"] = Val("\"past\"") }));
        Assert.Equal("2027-02-24", previous.GetProperty("month").GetString());
    }

    [Fact]
    public void A_drill_down_into_a_day_without_a_day_view_shows_its_month()
    {
        var calendar = CalendarOf(Restrictions("switchCalendarView",
            state: new() { ["month"] = Val("\"2027-03-10\""), ["view"] = Val("\"year\"") },
            parameters: new() { ["_view"] = Val("\"day\""), ["_date"] = Val("\"2027-07-04\"") }));
        Assert.Equal("month", calendar.GetProperty("view").GetString());
        Assert.Equal("2027-07-04", calendar.GetProperty("month").GetString());
        Assert.Equal(31, calendar.GetProperty("days").GetArrayLength());
    }

    [Fact]
    public void A_drill_down_into_a_day_with_a_day_view_shows_the_day()
    {
        var calendar = CalendarOf(Run("switchCalendarView",
            state: new() { ["month"] = Val("\"2026-10-28\"") },
            parameters: new() { ["_view"] = Val("\"day\""), ["_date"] = Val("\"2026-10-30\"") }));
        Assert.Equal("day", calendar.GetProperty("view").GetString());
        Assert.Equal("2026-10-30", calendar.GetProperty("month").GetString());
    }
}
