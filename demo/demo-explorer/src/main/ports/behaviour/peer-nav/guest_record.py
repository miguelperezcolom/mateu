# The Python twin (mateu-ui): PeerNavigationSupplier.peers() returns the same PeerNav.
from mateu_ui.core.route_registry import RouteEntry, RouteEntrySupplier
from mateu_ui.uidl import PeerNav, PeerNavigationSupplier, read_only

GUESTS = ["Ada Lovelace", "Alan Turing", "Grace Hopper"]


@read_only
class GuestRecord(PeerNavigationSupplier):
    id: int = 1

    def peers(self) -> PeerNav:
        return PeerNav(
            prev_label=GUESTS[self.id - 2] if self.id > 1 else None,
            prev_route=f"/guests/{self.id - 1}" if self.id > 1 else None,
            next_label=GUESTS[self.id] if self.id < len(GUESTS) else None,
            next_route=f"/guests/{self.id + 1}" if self.id < len(GUESTS) else None,
        )


class GuestRoutes(RouteEntrySupplier):
    # a route with a path parameter is a route entry, not a @ui
    def routes(self) -> list[RouteEntry]:
        return [RouteEntry(route="guests/:id", view_model=f"{__name__}.GuestRecord")]
