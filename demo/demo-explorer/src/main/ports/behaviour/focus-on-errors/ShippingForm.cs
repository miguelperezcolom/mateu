// Submit an incomplete shipment to focus the first rejected field.
using System.ComponentModel.DataAnnotations;
using Mateu.Uidl;

[UI("shipping-errors"), Title("Shipping")]
public class ShippingForm
{
    public string Company { get; set; } = "Acme";
    [Required] public string Recipient { get; set; } = "";
    [Required, EmailAddress] public string Email { get; set; } = "";
    [Required] public string City { get; set; } = "";

    [Button("Ship")]
    public Message Ship() => new($"Shipping to {Recipient} in {City}", MessageVariant.Success);
}
