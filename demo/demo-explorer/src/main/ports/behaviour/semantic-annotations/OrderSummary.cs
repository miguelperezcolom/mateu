// Apply the labels, formatting and action shortcut used by the order summary.
using System.ComponentModel.DataAnnotations;
using Mateu.Uidl;

[UI("order-summary"), Title("Order summary")]
public class OrderSummary
{
    [Required] public string Reference { get; set; } = "ORD-0042";
    [Money, Label("Total amount"), Help("Taxes included")] public double Total { get; set; } = 1499.9;

    [Toolbar("Save"), Shortcut("ctrl+alt+s")]
    public Message Save() => new($"Saved {Reference} for {Total}", MessageVariant.Success);
}
