// Compare a maximizable drawer, a collapsible bottom drawer and modeless notes.
using Mateu.Uidl;

[UI("drawers"), Title("Drawers")]
public class DrawersDemo
{
    public string Note { get; set; } = "";

    [Button("General drawer")]
    public Drawer GeneralDrawer() => new()
    {
        HeaderTitle = "Order ORD-1003", Subtitle = "Margaret Hamilton · Madrid", Size = DrawerSize.M, Maximizable = true,
        Content = new Text("Status: Open · 9 items · 99.50 € · Placed on 2026-09-23")
    };

    [Button("Bottom drawer")]
    public Drawer BottomDrawer() => new()
    {
        HeaderTitle = "Activity log", Position = DrawerPosition.Bottom, Collapsible = true,
        Content = new Text("09:12 Order created · 09:40 Paid · 11:05 Picked")
    };

    [Button("Modeless drawer")]
    public Drawer ModelessDrawer() => new()
    {
        HeaderTitle = "Side notes", Size = DrawerSize.S, Modeless = true,
        Content = new Text("No backdrop: you can keep typing in the page behind.")
    };
}
