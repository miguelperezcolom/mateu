// Select a supplier to change it, or add one with the same editor.
using Mateu.Uidl;

public record Supplier(string Id, string Name, string Country);

[UI("crud-labels"), Title("Suppliers")]
public class SuppliersCrud
{
    static readonly string[] Countries = ["Spain", "Portugal", "France", "Italy"];
    static readonly List<Supplier> Rows = Enumerable.Range(10, 50)
        .Select(i => new Supplier($"SUP-{i}", $"Supplier {i}", Countries[(i-10)%4])).ToList();

    [ReadOnly, OnRowSelected("pick")] public List<Supplier> Suppliers { get; set; } = Rows;
    [ReadOnly] public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string Country { get; set; } = "";

    public SuppliersCrud Pick(Supplier row) { Id = row.Id; return Change(); }

    [Button("Add supplier")]
    public SuppliersCrud Add() { Id = Name = Country = ""; return this; }

    [Button("Change")]
    public SuppliersCrud Change()
    {
        var row = Rows.Find(r => r.Id == Id);
        Name = row?.Name ?? "";
        Country = row?.Country ?? "";
        return this;
    }

    [Button("Save supplier")]
    public SuppliersCrud Save()
    {
        if (Id == "") Id = $"SUP-{10 + Rows.Count}";
        var i = Rows.FindIndex(r => r.Id == Id);
        var row = new Supplier(Id, Name, Country);
        if (i < 0) Rows.Add(row); else Rows[i] = row;
        Suppliers = Rows;
        return this;
    }

    [Button("Discard")] public SuppliersCrud Discard() => Change();
}
