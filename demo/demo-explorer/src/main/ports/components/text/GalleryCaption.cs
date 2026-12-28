// A text field displays the caption without an input.
using Mateu.Uidl;

[UI("gallery-caption"), Title("Gallery 1")]
public class GalleryCaption
{
    [Text]
    public string Caption { get; set; } = "Sunflowers";
}
