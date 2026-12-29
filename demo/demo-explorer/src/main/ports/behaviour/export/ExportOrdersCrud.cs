// Search fifty orders by customer, city or status and filter by amount.
using Mateu.Uidl;

public enum OrderStatus { Open, OnHold, Shipped, Delivered, Cancelled }

public class Order
{
    public string Id { get; set; } = "";
    public string Customer { get; set; } = "";
    public string City { get; set; } = "";
    public OrderStatus Status { get; set; }
    public DateOnly Date { get; set; }
    [RangeFilter] public double Amount { get; set; }
    public int Items { get; set; }
}

[UI("export"), Title("Orders — export")]
public class ExportOrdersCrud : Crud<Order>
{
    static readonly string[] Customers = ["Ada Lovelace", "Alan Turing", "Grace Hopper", "Linus Torvalds", "Margaret Hamilton",
        "Dennis Ritchie", "Barbara Liskov", "Ken Thompson", "Radia Perlman", "John Backus"];
    static readonly string[] Cities = ["Palma", "Madrid", "Barcelona", "Valencia", "Sevilla"];
    static readonly List<Order> Rows = Enumerable.Range(0, 50).Select(i => new Order {
        Id = $"ORD-{1001 + i}", Customer = Customers[i * 7 % 10], City = Cities[i * 3 % 5],
        Status = (OrderStatus)((i * 3 + i / 4) % 5), Date = new DateOnly(2026, 9, 1).AddDays(i * 11 % 60),
        Amount = 25 + i * 37 % 480 + i % 4 * 0.25, Items = 1 + i * 13 % 9
    }).ToList();

    public override bool CsvExportable => true;
    public override bool ExcelExportable => true;
    public override IEnumerable<Order> Fetch(string? search) => Rows.Where(r =>
        $"{r.Id} {r.Customer} {r.City} {r.Status}".Contains(search ?? "", StringComparison.OrdinalIgnoreCase));

    public override void Save(Order row)
    {
        if (string.IsNullOrEmpty(row.Id)) row.Id = Guid.NewGuid().ToString();
        var i = Rows.FindIndex(r => r.Id == row.Id);
        if (i < 0) Rows.Add(row); else Rows[i] = row;
    }
    public override void Delete(string id) => Rows.RemoveAll(r => r.Id == id);
}
