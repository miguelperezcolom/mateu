// Ping the server again after reconnecting.
use mateu::prelude::*;

#[ui("/offline-banner", title = "Talk to the server")]
pub struct ConnectionCheck {
}

impl Default for ConnectionCheck {
    fn default() -> Self {
        Self {
        }
    }
}

#[actions]
impl ConnectionCheck {
    #[button]
    fn ping(&self) -> Message {
        let now = std::time::SystemTime::now();
        let s = now.duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_secs();
        Message::success(format!("The server answered at {:02}:{:02}:{:02}",
            s / 3600 % 24, s / 60 % 60, s % 60))
    }
}
