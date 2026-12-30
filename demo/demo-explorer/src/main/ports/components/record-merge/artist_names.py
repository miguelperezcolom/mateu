# Compare the spelling of a name in two records.
from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import RecordMerge, MergeRecord, MergeField


@ui("artist-names")
class ArtistNames(ComponentTreeSupplier):
    def component(self):
        return RecordMerge(
            title="Check artist names",
            records=(MergeRecord(id="a", label="Catalogue"), MergeRecord(id="b", label="Archive")),
            fields=(MergeField.of("name", "Name", "Vincent van Gogh", "Vincent Van Gogh"),),
        )
