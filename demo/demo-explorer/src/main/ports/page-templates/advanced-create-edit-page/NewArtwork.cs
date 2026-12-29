// Supply the state and actions for advanced-create-edit-page in routes.yaml.
using Mateu.Uidl;

[UI]
public class NewArtwork
{
    public string? Title { get; set; }
    public string? Artist { get; set; }
    public int? Year { get; set; }
    public string? Classification { get; set; }
    public string? Medium { get; set; }
    public string? Dimensions { get; set; }
    public string? CreditLine { get; set; }

    [Action]
    public Message Save() => new($"Saved “{Title}” by {Artist}");
}
