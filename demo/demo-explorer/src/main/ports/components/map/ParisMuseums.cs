// The two markers use latitude and longitude in degrees.
using Mateu.Uidl;

[UI("paris-museums")]
public class ParisMuseums : IComponentTreeSupplier
{
    public IComponent Component() => new Map
    {
        Style = "height: 22rem;",
        Markers =
        [
            new MapMarker { Id = "louvre", Latitude = 48.8606, Longitude = 2.3376, Label = "Louvre" },
            new MapMarker { Id = "orsay", Latitude = 48.8600, Longitude = 2.3266, Label = "Musée d'Orsay" },
        ],
    };
}
