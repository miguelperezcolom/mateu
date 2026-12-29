// Count arrivals and departures and show the last check time.
using Mateu.Uidl;

[UI("return-state"), Title("Occupancy")]
public class OccupancyCounter
{
    [Section("Guests in house")] public int Guests { get; set; } = 140;
    [PlainText] public string UpdatedAt { get; set; } = "";
    [Section("Shift")] public string Receptionist { get; set; } = "Grace";

    [Button("Arrival (+1)")] public OccupancyCounter Arrival() { Guests++; return this; }
    [Button("Departure (−1)")] public OccupancyCounter Departure() { Guests--; return this; }
    [Button("Check time")]
    public OccupancyCounter Check()
    {
        UpdatedAt = DateTime.Now.ToString("HH:mm:ss");
        return this;
    }
}
