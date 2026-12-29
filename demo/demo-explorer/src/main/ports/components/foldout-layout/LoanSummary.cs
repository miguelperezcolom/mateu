// The overview stays in view under the loan title.
using Mateu.Uidl;

[UI("loan-summary")]
public class LoanSummary : IComponentTreeSupplier
{
    public IComponent Component() => new FoldoutLayout
    {
        HeaderTitle = "Loan 42",
        Overview = new Text("On loan to Paris"),
    };
}
