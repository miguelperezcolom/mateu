// Compare the spelling of a name in two records.
using Mateu.Uidl;

[UI("artist-names")]
public class ArtistNames : IComponentTreeSupplier
{
    public IComponent Component() => new RecordMerge
    {
        Title = "Check artist names",
        Records = [new MergeRecord("a", "Catalogue"), new MergeRecord("b", "Archive")],
        Fields = [new MergeField("name", "Name", ["Vincent van Gogh", "Vincent Van Gogh"])],
    };
}
