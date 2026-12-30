// Edit the shipping address independently of the read-only customer details.
using Mateu.Uidl;

public record Address
{
    public string Street { get; set; } = "1 Navy Yard";
    public string City { get; set; } = "Arlington";
    public string PostalCode { get; set; } = "22202";
}

[UI("x/behaviour/embedded-orchestrators/address")]
public class ShippingAddressView : AutoEditableView<Address>
{
    static Address stored = new();
    public override Address Load() => stored with { };
    public override void Persist(Address address) => stored = address with { };
}

[UI("embedded-orchestrators"), Title("Customer")]
public class CustomerPage
{
    [Section("Customer"), PlainText] public string Name { get; set; } = "Grace Hopper";
    [PlainText] public string CustomerSince { get; set; } = "2019";
    [Section("Shipping address"), Inline] public ShippingAddressView Address { get; set; } = new();
}
