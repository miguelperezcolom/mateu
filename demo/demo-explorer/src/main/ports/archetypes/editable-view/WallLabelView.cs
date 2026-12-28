// Edit the wall label and keep the last saved copy in memory.
using System.ComponentModel.DataAnnotations;
using Mateu.Uidl;

public record WallLabel
{
    [Required] public string Title { get; set; } = "Water Lilies";
    public string Artist { get; set; } = "Claude Monet, 1906";
    public string Text { get; set; } = "The horizon has gone: only water, reflected sky and the flowers remain.";
}

[UI("editable-view")]
public class WallLabelView : AutoEditableView<WallLabel>
{
    private static WallLabel stored = new();

    public override WallLabel Load() => stored with { };
    public override void Persist(WallLabel label) => stored = label with { };
}
