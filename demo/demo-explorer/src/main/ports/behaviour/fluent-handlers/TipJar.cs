// Add one or five euros to the running total.
using Mateu.Uidl;

[UI("fluent-handlers")]
public class TipJar : IComponentTreeSupplier
{
    public int Tips { get; set; }

    public IComponent Component() => new VerticalLayout
    {
        Content = [
            new Text("Tips today: ${state.tips} €"),
            new HorizontalLayout { Spacing = true, Content = [new Button("+1 €", "one"), new Button("+5 €", "five")] }
        ]
    };

    [Action] public TipJar One() { Tips++; return this; }
    [Action] public TipJar Five() { Tips += 5; return this; }
}
