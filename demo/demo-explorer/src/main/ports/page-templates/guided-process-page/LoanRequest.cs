// Supply the state and actions for guided-process-page in routes.yaml.
using Mateu.Uidl;

[UI]
public class LoanRequest
{
    public string? Artwork { get; set; }
    public string? Borrower { get; set; }
    public string? Exhibition { get; set; }
    public DateOnly? Leaves { get; set; }
    public DateOnly? Returns { get; set; }
    public double? InsuranceValue { get; set; }
    public string? Courier { get; set; }

    [Action]
    public Message Send() => new($"Loan of “{Artwork}” to {Borrower} requested");
}
