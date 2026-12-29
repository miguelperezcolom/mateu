// The panel groups actions for a single loan.
using Mateu.Uidl;

[UI("loan-actions")]
public class LoanActions : IComponentTreeSupplier
{
    public IComponent Component() => new ActionPanel
    {
        Label = "Loan actions",
        Categories = [new ActionPanelCategory("Loans")
        {
            Actions = [new ActionPanelItem("Check status", "checkStatus")],
        }],
    };

    [Action]
    public Message CheckStatus() => new Message("Approved");
}
