// The C# twin (Mateu.NET): the board is the view's component tree; where each card lives is a
// public property (the view's state), and a move runs the method named by MoveActionId.
using System.Text.Json;
using Mateu.Dtos;
using Mateu.Uidl;

[UI("conservation-board")]
public class ConservationBoard : IComponentTreeSupplier
{
    record Task(string Id, string Title, string Artwork, string Priority);

    static readonly Task[] Tasks =
    [
        new("t1", "Reframe", "The Starry Night", "high"),
        new("t2", "Clean varnish", "Girl with a Pearl Earring", "normal"),
        new("t3", "Condition report", "The Night Watch", "normal"),
        new("t4", "Humidity check", "Water Lilies", "low"),
        new("t5", "Photograph", "The Kiss", "normal"),
    ];

    // card id → column id: a component view keeps its plain (text, number, boolean) properties only
    public string T1 { get; set; } = "todo";
    public string T2 { get; set; } = "todo";
    public string T3 { get; set; } = "doing";
    public string T4 { get; set; } = "done";
    public string T5 { get; set; } = "doing";

    System.Reflection.PropertyInfo Place(string id) => GetType().GetProperty(id.ToUpperInvariant())!;

    public IComponent Component() => new Kanban
    {
        MoveActionId = "moveTask",
        Columns = [Column("todo", "To do", "#64748b"), Column("doing", "In progress", "#2563eb"), Column("done", "Done", "#16a34a")],
    };

    KanbanColumn Column(string id, string title, string color) => new()
    {
        Id = id, Title = title, Color = color,
        Cards = Tasks.Where(t => (string?)Place(t.Id).GetValue(this) == id)
            .Select(t => new KanbanCard
            {
                Id = t.Id, Title = t.Title, Description = t.Artwork, Badge = t.Priority,
                Color = t.Priority == "high" ? "#dc2626" : null, ActionId = "openTask",
            })
            .ToList(),
    };

    static string? Text(object? value) => value is JsonElement e ? e.GetString() : value as string;

    [Action]
    public object MoveTask(RunActionRqDto rq)
    {
        var id = Text(rq.Parameters["_cardId"])!;
        var card = Tasks.First(t => t.Id == id);
        var to = Text(rq.Parameters["_toColumnId"])!;
        Place(card.Id).SetValue(this, to);
        return new object[] { this, Message.Success($"{card.Title} → {to}") };
    }

    [Action]
    public Message OpenTask(RunActionRqDto rq)
    {
        var id = ((JsonElement)rq.Parameters["_clickedCard"]!).GetProperty("id").GetString();
        return new Message($"Opened {Tasks.First(t => t.Id == id).Title}");
    }
}
