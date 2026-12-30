// The action reports the length of each captured data URI.
use mateu::prelude::*;

#[ui("/delivery-proof", title = "Proof of delivery")]
#[derive(Default)]
pub struct DeliveryProof {
    received_by: String,
    #[field(signature)] signature: String,
    #[field(photo_capture)] photo: String,
    #[field(file_upload)] datasheet: String,
}

#[actions]
impl DeliveryProof {
    #[button]
    fn confirm(&self) -> Message {
        Message::success(format!("Signature: {} KB · photo: {} KB",
            self.signature.len() / 1024, self.photo.len() / 1024))
    }
}
