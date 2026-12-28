// Each column reads the matching key from every row.
using Mateu.Uidl;

[UI("gallery-grid")]
public class GalleryGrid : IComponentTreeSupplier
{
    public IComponent Component() => new Grid
    {
        Content =
        [
            new GridColumn { Id = "title", Label = "Title" },
            new GridColumn { Id = "room", Label = "Room" },
        ],
        Page = new GridPage
        {
            Content =
            [
                new { title = "Sunflowers", room = "Room 12" },
                new { title = "Water Lilies", room = "Room 14" },
            ],
            TotalElements = 2,
        },
    };
}
