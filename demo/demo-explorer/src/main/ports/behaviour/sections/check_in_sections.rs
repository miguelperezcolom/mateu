// The document section uses a property list.
use mateu::prelude::*;

#[ui("/check-in", title = "Check-in")]
pub struct CheckInSections {
    #[field(section("Guest"))] first_name: String,
    #[field(section("Guest"))] last_name: String,
    #[field(section("Guest"))] email: String,
    #[field(section("Document", property_list = true))] document_type: String,
    #[field(section("Document", property_list = true))] document_number: String,
    #[field(section("Notes"))] notes: String,
}

impl Default for CheckInSections {
    fn default() -> Self {
        Self {
            first_name: "Ada".into(),
            last_name: "Lovelace".into(),
            email: "ada@example.com".into(),
            document_type: "Passport".into(),
            document_number: "X1234567".into(),
            notes: "".into(),
        }
    }
}
