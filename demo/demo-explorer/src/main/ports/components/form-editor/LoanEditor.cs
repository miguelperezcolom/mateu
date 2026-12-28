// The editor starts with one text field for the borrowing museum.
using Mateu.Uidl;

[UI("loan-editor")]
public class LoanEditor : IComponentTreeSupplier
{
    public IComponent Component() => new FormEditor(
        "{\"name\":\"Loan\",\"fields\":[{\"id\":\"museum\",\"label\":\"Museum\",\"dataType\":\"string\"}]}");
}
