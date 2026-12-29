// Move selected orders between Open, On hold and Shipped.
using Mateu.Dtos;
using Mateu.Uidl;
using System.Text.Json;

public record Order(string Id, string Customer, string City, string Status, double Amount);

[UI("drag-rows"), Title("Order triage")]
public class OrderTriage : IComponentTreeSupplier
{
    static readonly string[] Customers = ["Ada Lovelace", "Alan Turing", "Grace Hopper", "Linus Torvalds", "Margaret Hamilton",
        "Dennis Ritchie", "Barbara Liskov", "Ken Thompson", "Radia Perlman", "John Backus"];
    static readonly string[] Cities = ["Palma", "Madrid", "Barcelona", "Valencia", "Sevilla"];
    static readonly string[] Targets = ["Open", "On hold", "Shipped"];
    internal static readonly List<Order> Rows = Enumerable.Range(0, 50).Where(i => (i*3+i/4)%5 < 3)
        .Select(i => new Order($"ORD-{1001+i}", Customers[i*7%10], Cities[i*3%5],
            Targets[(i*3+i/4)%5], 25 + i*37%480 + i%4*0.25)).ToList();

    public IComponent Component() => new VerticalLayout { Content = Targets.Select(status => (IComponent)new DropZone {
        Title = status, Subtitle = Rows.Count(r => r.Status == status).ToString(),
        Accept = "order", ActionId = "moveOrders",
        Parameters = new Dictionary<string, object?> { ["status"] = status }
    }).Append(new MicroFrontend("", "/triage-orders")).ToList() };

    [Action]
    public OrderTriage MoveOrders(RunActionRqDto rq)
    {
        var status = rq.Parameters["status"]?.ToString();
        if (status is null || !Targets.Contains(status)) return this;
        var ids = JsonSerializer.SerializeToElement(rq.Parameters["_draggedIds"])
            .EnumerateArray().Select(e => e.ToString()).ToHashSet();
        for (var i = 0; i < Rows.Count; i++)
            if (ids.Contains(Rows[i].Id)) Rows[i] = Rows[i] with { Status = status };
        return this;
    }
}

[UI("triage-orders"), DragRows("order")]
public class Orders : IListing<Order>
{
    public ListingData<Order> Search(SearchRequest request) => ListingData.From(OrderTriage.Rows);
}
