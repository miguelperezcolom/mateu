// Summarize answers from all three steps.
using System.ComponentModel.DataAnnotations;
using Mateu.Uidl;

public enum RoomType { Single, Double, Suite }

[UI("cross-step-state"), Title("Room booking"), WizardProgress("bar")]
public class BookingWizard : Wizard
{
    [Step(1), Required] public string Name { get; set; } = "";
    [Step(2), Required] public RoomType Room { get; set; } = RoomType.Double;
    [Step(2), Required] public int Nights { get; set; } = 2;
    [Step(3)] public bool Breakfast { get; set; } = false;
    [Step(4), PlainText] public string Summary { get; set; } = "";

    public override string? StepTitle(int n) => n switch
    {
        1 => "Guest", 2 => "Stay", 3 => "Extras", 4 => "Confirmation", _ => null,
    };

    public override string? CompletionActionLabel => "Book";
    public override string CompletionActionId => "book";
    public override int? CompletionAvailableFromStep => 3;

    public override void OnNext(int from, int to)
    {
        if (to == 4) Summary = $"{Name}: {Nights} nights in a {Room.ToString().ToLowerInvariant()} room"
            + (Breakfast ? ", breakfast included." : ", no breakfast.");
    }

    public override Message Complete() => new(Summary);
}
