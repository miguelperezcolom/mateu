// Compare inferred widgets with explicit stereotypes.
use mateu::prelude::*;

#[ui("/every-basic-field", title = "Every basic field")]
pub struct EveryBasicField {
    text: String,
    integer: i64,
    decimal: f64,
    flag: bool,
    #[field(date)] date: String,
    #[field(time)] time: String,
    #[field(date_time)] date_time: String,
    #[field(stereotype = "email")] email: String,
    #[field(password)] password: String,
    #[field(stereotype = "textarea")] notes: String,
    #[field(stereotype = "toggle")] active: bool,
    #[field(stereotype = "stars")] rating: i64,
    #[field(stereotype = "slider", slider_min = 0, slider_max = 100)] volume: i64,
}

impl Default for EveryBasicField {
    fn default() -> Self {
        Self {
            text: "Hello".into(),
            integer: 42,
            decimal: 3.14,
            flag: true,
            date: "2026-11-08".into(),
            time: "09:30".into(),
            date_time: "2026-11-08T09:30".into(),
            email: "ada@example.com".into(),
            password: "secret".into(),
            notes: "".into(),
            active: true,
            rating: 4,
            volume: 30,
        }
    }
}

#[actions]
impl EveryBasicField {
    #[button]
    fn show(&self) -> Message {
        Message::new(format!("integer={} date={} rating={} volume={}",
            self.integer, self.date, self.rating, self.volume))
    }
}
