// Save the whole customer or clear and validate the inline billing address.
using Mateu.Uidl;

public class Contact
{
    public string Email { get; set; } = "ada@example.com";
    public string Phone { get; set; } = "+34 600 000 000";
}

public class Address
{
    public string Street { get; set; } = "1 Analytical St.";
    public string City { get; set; } = "London";

    [Toolbar] public Message Validate() => new($"Address of {City} validated", MessageVariant.Success);
    [Button] public Address Clear() { Street = City = ""; return this; }
}

[UI("nested-forms"), Title("Customer")]
public class CustomerForm
{
    [Section("Customer")] public string Name { get; set; } = "Ada Lovelace";
    public Contact Contact { get; set; } = new();
    [Section("Billing address"), Inline] public Address Billing { get; set; } = new();

    [Button] public Message Save() => new($"{Name} · {Contact.Email} · {Billing.City}", MessageVariant.Success);
}
