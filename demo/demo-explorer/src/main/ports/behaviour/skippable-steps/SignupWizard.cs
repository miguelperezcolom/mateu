// Reject admin and let the visitor skip interests.
using System.ComponentModel.DataAnnotations;
using Mateu.Uidl;

[UI("skippable-steps"), Title("Sign up"), WizardProgress("bar")]
public class SignupWizard : Wizard
{
    [Step(1), Required] public string UserName { get; set; } = "";
    [Step(2), Required] public string Topics { get; set; } = "";
    [Step(3)] public bool AcceptTerms { get; set; } = true;
    [Step(4), PlainText] public string Message { get; set; } = "";

    public override string? StepTitle(int n) => n switch
    {
        1 => "Account", 2 => "Interests", 3 => "Finish", 4 => "Welcome", _ => null,
    };
    public override bool StepSkippable(int n) => n == 2;
    public override object? BeforeStepNavigate(int from, int to) =>
        from == 1 && string.Equals(UserName, "admin", StringComparison.OrdinalIgnoreCase)
            ? Mateu.Uidl.Message.Error("'admin' is reserved — pick another user name") : null;

    public override string? CompletionActionLabel => "Create account";
    public override string CompletionActionId => "create";
    public override int? CompletionAvailableFromStep => 3;

    public override void OnNext(int from, int to)
    {
        if (to == 4) Message = "Welcome aboard!";
    }

    public override Message Complete() => new(Message);
}
