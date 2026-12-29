// Compare the spelling of a name in two records.
use mateu::prelude::*;

#[ui("/artist-names")]
#[derive(Default)]
pub struct ArtistNames {}

impl Page for ArtistNames {
    fn component(&self) -> Option<Component> {
        Some(wire::RecordMergeDto::new().title("Check artist names")
            .records(vec![wire::MergeRecordDto::new().id("a").label("Catalogue"),
                          wire::MergeRecordDto::new().id("b").label("Archive")])
            .fields(vec![wire::MergeFieldDto::new().field_id("name").label("Name")
                .values(vec!["Vincent van Gogh".into(), "Vincent Van Gogh".into()]).differs(true)]).into())
    }
}
