// The notification gives a short update about a loan.
using Mateu.Uidl;

[UI("loan-notice")]
public class LoanNotice : IComponentTreeSupplier
{
    public IComponent Component() => new Notification("Approved")
    {
        Title = "Loan 42",
    };
}
