// An offer can display a price without a purchase action.
using Mateu.Uidl;

[UI("weekend-pass")]
public class WeekendPass : IComponentTreeSupplier
{
    public IComponent Component() => new OfferCard
    {
        Title = "Weekend pass", Subtitle = "Two museums", PriceLabel = "€ 24",
    };
}
