// The anchor date selects the month containing both events.
using Mateu.Uidl;

[UI("museum-calendar")]
public class MuseumCalendar : IComponentTreeSupplier
{
    public IComponent Component() => new Calendar
    {
        Month = new System.DateOnly(2026, 11, 1),
        Events =
        [
            new CalendarEvent { Id = "tour", Title = "Guided tour", Date = new System.DateOnly(2026, 11, 10) },
            new CalendarEvent { Id = "gala", Title = "Patrons' gala", Date = new System.DateOnly(2026, 11, 21) },
        ],
    };
}
