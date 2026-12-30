// Let the server apply the caller’s roles to the record and its actions.
using Mateu.Uidl;

[UI("permissions"), Title("Payroll record")]
public class PayrollRecord
{
    public string Employee { get; set; } = "Ada Lovelace";
    [ReadOnlyUnless(Roles = ["manager"])] public string Department { get; set; } = "Engineering";
    [EyesOnly(Roles = ["staff", "manager"])] public string InternalNotes { get; set; } = "Prefers async stand-ups";
    [EyesOnly(Roles = ["manager"])] public int Salary { get; set; } = 72000;

    [Button("Approve raise"), DisabledUnless(Roles = ["manager"])]
    public Message ApproveRaise() => new("Raise approved for " + Employee);
}
