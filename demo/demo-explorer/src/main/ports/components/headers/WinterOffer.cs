// The overline dates the offer and the subtitle explains when it applies.
using Mateu.Uidl;

[UI("winter-offer")]
public class WinterOffer : IComponentTreeSupplier
{
    public IComponent Component() => new HeroSection
    {
        Overline = "Winter 2026",
        Title = "Stay three nights, pay two",
        Subtitle = "Every weekend from December to February",
        Centered = true,
    };
}
