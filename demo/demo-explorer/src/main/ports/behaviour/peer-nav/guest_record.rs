// Move to the previous or next guest without leaving the record view.
use mateu::prelude::*;

#[ui("/guests/:id", read_only)]
pub struct GuestRecord { id: i64 }

impl Default for GuestRecord {
    fn default() -> Self { Self { id: 1 } }
}

impl Page for GuestRecord {
    fn peers(&self) -> Option<wire::PeerNavDto> {
        let guests = ["Ada Lovelace", "Alan Turing", "Grace Hopper"];
        let mut nav = wire::PeerNavDto::new();
        if (2..=3).contains(&self.id) {
            nav = nav.prev_label(guests[self.id as usize - 2]).prev_route(format!("/guests/{}", self.id - 1));
        }
        if (1..=2).contains(&self.id) {
            nav = nav.next_label(guests[self.id as usize]).next_route(format!("/guests/{}", self.id + 1));
        }
        Some(nav)
    }
}
