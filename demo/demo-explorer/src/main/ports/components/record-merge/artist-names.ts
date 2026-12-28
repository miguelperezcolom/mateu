// Compare the spelling of a name in two records.
import { type ComponentProps, fluent, type wire, ui } from "@mateu-io/server";

const RecordMerge = fluent<ComponentProps & Omit<wire.RecordMergeDto, "type">>("RecordMerge");

@ui("artist-names")
export class ArtistNames {
  component() {
    return new RecordMerge({
      title: "Check artist names",
      records: [{ id: "a", label: "Catalogue" }, { id: "b", label: "Archive" }],
      fields: [{
        fieldId: "name", label: "Name", values: ["Vincent van Gogh", "Vincent Van Gogh"], differs: true,
      }],
    });
  }
}
