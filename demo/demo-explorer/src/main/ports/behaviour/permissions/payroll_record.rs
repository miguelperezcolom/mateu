// Let the server apply the caller’s roles to the record and its actions.
use mateu::prelude::*;
#[ui("/permissions", title = "Payroll record")]
pub struct PayrollRecord {
    employee: String,
    #[field(read_only_unless(roles = ["manager"]))] department: String,
    #[field(eyes_only(roles = ["staff", "manager"]))] internal_notes: String,
    #[field(eyes_only(roles = ["manager"]))] salary: i64,
}

impl Default for PayrollRecord {
    fn default() -> Self {
        Self {
            employee: "Ada Lovelace".into(), department: "Engineering".into(),
            internal_notes: "Prefers async stand-ups".into(), salary: 72000,
        }
    }
}

#[actions]
impl PayrollRecord {
    #[button("Approve raise")]
    #[disabled_unless(roles = ["manager"])]
    fn approve_raise(&self) -> Message { Message::success(format!("Raise approved for {}", self.employee)) }
}
