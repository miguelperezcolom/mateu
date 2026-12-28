// The loan status stays visible after the notification disappears.
using Mateu.Uidl;

[UI("loan-notice")]
public class LoanNotice : IComponentTreeSupplier
{
    public IComponent Component() => new HorizontalLayout
    {
        Spacing = true,
        Content = [new Text("Loan 42 · Approved"), new Notification("Approved") { Title = "Loan 42" }],
    };
}
