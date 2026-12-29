// Navigate with Alt+1 and Alt+2 and sync with Alt+S.
using Mateu.Uidl;

[UI("/arrivals"), Title("Arrivals"), ReadOnly]
public class Arrivals { public string Hint { get; set; } = "Alt+2 → Departures, Alt+S → sync, ? → the list of shortcuts."; }

[UI("/departures"), Title("Departures"), ReadOnly]
public class Departures { public string Hint { get; set; } = "Alt+1 → Arrivals."; }

[App("App shortcuts demo", CommandCenter = true)]
[AppShortcut(Key = "alt+1", Route = "/arrivals", Label = "Arrivals", Code = "ARR")]
[AppShortcut(Key = "alt+2", Route = "/departures", Label = "Departures", Code = "DEP")]
[AppShortcut(Key = "alt+s", ActionId = "syncNow", Label = "Sync now", Code = "SYNC")]
public class ShortcutsDemoApp
{
    [MenuItem("Arrivals")] public Arrivals OpenArrivals() => new();
    [MenuItem("Departures")] public Departures OpenDepartures() => new();
    [Action] public Message SyncNow() => new("Synced (Alt+S)", MessageVariant.Success);
}
