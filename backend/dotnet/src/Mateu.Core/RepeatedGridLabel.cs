using Mateu.Dtos;

namespace Mateu.Core;

/// <summary>A grid that opens a section or a tab and is named like it ([Section("Services")] over a
/// Services list, a "Passengers" tab holding the passengers) would print the same word twice: the
/// heading and, right under it, the grid's own label. The grid's label is dropped — the hidden-label
/// convention (an empty label): renderers still name the grid from its field id. Only the FIRST field
/// of the container counts, and a tab strip met before any field stops the search (mirrors Java's
/// RepeatedGridLabel).</summary>
internal static class RepeatedGridLabel
{
    public static List<ClientSideComponentDto> Dropped(List<ClientSideComponentDto> fields, string? title)
    {
        if (string.IsNullOrWhiteSpace(title)) return fields;
        for (var i = 0; i < fields.Count; i++)
        {
            var metadata = fields[i].Metadata;
            if (metadata is TabLayoutMetadataDto) return fields;
            if (metadata is not FormFieldMetadataDto field) continue;
            if (field.Stereotype != "grid" || !Same(field.Label, title)) return fields;
            var copy = new List<ClientSideComponentDto>(fields);
            copy[i] = fields[i] with { Metadata = field with { Label = "" } };
            return copy;
        }
        return fields;
    }

    private static bool Same(string? a, string b) =>
        a is not null && string.Equals(a.Trim(), b.Trim(), StringComparison.OrdinalIgnoreCase);
}
