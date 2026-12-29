// Edit the line items and recalculate the quote total.
using Mateu.Uidl;

public record Line(string Concept, int Quantity, double Price);

[UI("editable-grid-field"), Title("Quote")]
public class QuoteForm
{
    public string Customer { get; set; } = "Acme";

    [InlineEditing]
    public List<Line> Lines { get; set; } = [new("Consulting", 2, 450), new("Travel", 1, 120)];

    [ReadOnly] public double Total { get; set; } = 1020;

    [Button("Recalculate")]
    public QuoteForm Recalculate()
    {
        Total = Lines.Sum(line => line.Quantity * line.Price);
        return this;
    }
}
