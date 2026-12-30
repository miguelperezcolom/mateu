// Capture trip costs and review an expense claim before sending it.
using System.ComponentModel.DataAnnotations;
using Mateu.Uidl;

[UI("drafts"), Title("Expense claim")]
public class ClaimWizard : Wizard, IDraftable
{
    [Step(1), Required] public string Purpose { get; set; } = "";
    [Step(2)] public double Hotel { get; set; }
    [Step(2)] public double Travel { get; set; }
    [Step(3)] public string Comments { get; set; } = "";
    [Step(4), PlainText] public string Message { get; set; } = "";

    static (string Purpose, double Hotel, double Travel, string Comments, int Step)? draft;
    public override string? StepTitle(int step) => new[] { "Trip", "Costs", "Review", "Sent" }[step-1];

    public object? SaveDraft()
    {
        var step = Comments != "" ? 3 : Hotel != 0 || Travel != 0 ? 2 : 1;
        draft = (Purpose, Hotel, Travel, Comments, step);
        return new Message($"Draft saved on step '{StepTitle(step)}'");
    }

    public int? ResumeStep()
    {
        if (draft is not { } d) return null;
        (Purpose, Hotel, Travel, Comments) = (d.Purpose, d.Hotel, d.Travel, d.Comments);
        return d.Step;
    }

    public object CloseDraft() => "/drafts";
    public override string? CompletionActionLabel => "Send claim";
    public override int? CompletionAvailableFromStep => 3;
    public override void OnNext(int from, int to)
    {
        if (to == 4) { draft = null; Message = "Claim sent."; }
    }
    public override Message Complete() => new(Message);
}
