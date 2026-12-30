// Display the trip steps in a rail.
using System.ComponentModel.DataAnnotations;
using Mateu.Uidl;

[UI("progress-styles"), Title("Trip — guided-process rail"), WizardProgress("rail")]
public class RailTrip : Wizard
{
    [Step(1), Required] public string Destination { get; set; } = "Lisbon";
    [Step(2)] public int Nights { get; set; } = 3;
    [Step(3)] public int Travellers { get; set; } = 2;
    [Step(4), PlainText] public string Message { get; set; } = "";

    public override string? StepTitle(int n) => n switch
    {
        1 => "Where", 2 => "When", 3 => "Who", 4 => "Booked", _ => null,
    };

    public override string? CompletionActionLabel => "Book";
    public override string CompletionActionId => "book";
    public override int? CompletionAvailableFromStep => 3;

    public override void OnNext(int from, int to)
    {
        if (to == 4) Message = "Trip booked.";
    }

    public override Message Complete() => new(Message);
}
