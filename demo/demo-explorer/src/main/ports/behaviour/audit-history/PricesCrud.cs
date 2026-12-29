// Group price and stock changes by save time in the product history.
using Mateu.Uidl;

public class Product
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public double Price { get; set; }
    public int Stock { get; set; }
}

[UI("audit-history"), Title("Price list")]
public class PricesCrud : Crud<Product>, IAuditable
{
    static readonly List<Product> Rows = Enumerable.Range(0, 50).Select(i => new Product {
        Id = $"P-{1+i}", Name = $"Product {1+i}", Price = 5 + i*7 % 60, Stock = i*11 % 30
    }).ToList();
    static readonly DateTime Start = new(2026, 11, 2, 10, 30, 0);
    static readonly List<AuditEntry> Trail = [
        new(Start, "ada", "update", "P-1 price", "4.5", "5.0"),
        new(Start, "ada", "update", "P-1 stock", "3", "0")
    ];

    public override IEnumerable<Product> Fetch(string? search) => Rows;
    public override bool CanCreate => false;
    public override bool CanDelete => false;
    public override void Save(Product row)
    {
        var i = Rows.FindIndex(p => p.Id == row.Id);
        var old = Rows[i];
        var now = DateTime.Now;
        void Record(string field, object before, object after)
        {
            if (!Equals(before, after)) Trail.Add(new(now, "you", "update",
                row.Id + " " + field, before.ToString(), after.ToString()));
        }
        Record("price", old.Price, row.Price);
        Record("stock", old.Stock, row.Stock);
        Rows[i] = row;
    }
    public ListingData<AuditEntry> History(string searchText, AuditFilters filters, Pageable pageable) =>
        ListingData.From(Trail.Where(e => $"{e.Field} {e.Who}".Contains(searchText, StringComparison.OrdinalIgnoreCase)));
}
