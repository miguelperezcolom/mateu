// Move to the previous or next guest without leaving the record view.
import { readOnly, RouteEntrySupplier, typeName } from "@mateu-io/server";

const guests = ["Ada Lovelace", "Alan Turing", "Grace Hopper"];

export class GuestRoutes extends RouteEntrySupplier {
  routes() { return [{ route: "guests/:id", viewModel: typeName(GuestRecord) }]; }
}

@readOnly()
export class GuestRecord {
  id = 1;

  peers() {
    const i = Number(this.id);
    return {
      prevLabel: guests[i - 2],
      prevRoute: i > 1 ? "/guests/" + (i - 1) : undefined,
      nextLabel: guests[i],
      nextRoute: i < guests.length ? "/guests/" + (i + 1) : undefined,
    };
  }
}
