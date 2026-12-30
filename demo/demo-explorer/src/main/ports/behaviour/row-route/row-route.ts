// Open the detail of a selected room using its identifier.
import { Listing, title, ui } from "@mateu-io/server";

class Room {
  id = "";
  type = "";
  status = "";
}

const rows = [
  Object.assign(new Room(), { id: "101", type: "Single", status: "Ready" }),
  Object.assign(new Room(), { id: "214", type: "Sea-view double", status: "Occupied" }),
  Object.assign(new Room(), { id: "305", type: "Suite", status: "Cleaning" }),
];

@ui("row-route")
@title("Rooms")
export class RoomList extends Listing(Room) {
  search() { return rows; }
  view(id: string) { return rows.find(r => r.id === id); }
}
