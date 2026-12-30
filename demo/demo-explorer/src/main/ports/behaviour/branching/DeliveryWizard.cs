// Ask for an address only for home delivery.
using System.ComponentModel.DataAnnotations;
using Mateu.Uidl;

public enum DeliveryMethod { PickupInStore, HomeDelivery }

[UI("branching"), Title("Delivery"), WizardProgress("bar")]
public class DeliveryWizard : Wizard
{
    [Step(1), Required] public DeliveryMethod Method { get; set; } = DeliveryMethod.PickupInStore;
    [Step(2), Required] public string Street { get; set; } = "";
    [Step(2), Required] public string City { get; set; } = "";
    [Step(3)] public string Notes { get; set; } = "";
    [Step(4), PlainText] public string Message { get; set; } = "";

    public override string? StepTitle(int n) => n switch
    {
        1 => "How", 2 => "Address", 3 => "Confirm", 4 => "Done", _ => null,
    };
    public override bool StepApplies(int n) => n != 2 || Method == DeliveryMethod.HomeDelivery;

    public override string? CompletionActionLabel => "Place order";
    public override string CompletionActionId => "placeOrder";
    public override int? CompletionAvailableFromStep => 3;

    public override void OnNext(int from, int to)
    {
        if (to == 4) Message = Method == DeliveryMethod.HomeDelivery
            ? $"Order placed — shipping to {Street}, {City}." : "Order placed — pick it up in store.";
    }

    public override Message Complete() => new(Message);
}
