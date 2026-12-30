// Filter hotels by nightly price, opening date and board.
import { Crud, date, enumOf, rangeFilter, title, ui } from "@mateu-io/server";

enum Board {
  ROOM_ONLY = "ROOM_ONLY", BREAKFAST = "BREAKFAST", HALF_BOARD = "HALF_BOARD", ALL_INCLUSIVE = "ALL_INCLUSIVE",
}

class Hotel {
  name = "";
  @rangeFilter() price = 0;
  @date() openedOn = "";
  @enumOf(Board) board = Board.ROOM_ONLY;
}

const hotel = (name: string, price: number, openedOn: string, board: Board) =>
  Object.assign(new Hotel(), { name, price, openedOn, board });
const hotels = [
  hotel("Sea Breeze", 89, "2015-05-01", Board.BREAKFAST),
  hotel("Old Town Inn", 65, "1998-03-12", Board.ROOM_ONLY),
  hotel("Palm Resort", 210, "2021-06-20", Board.ALL_INCLUSIVE),
  hotel("Harbour View", 140, "2010-09-09", Board.HALF_BOARD),
  hotel("Mountain Lodge", 120, "2005-11-30", Board.HALF_BOARD),
];

@ui("stereotype-ranges")
@title("Hotels")
export class HotelFinder extends Crud(Hotel) {
  fetch() { return hotels; }
  get(name: string) { return hotels.find(h => h.name === name); }
  override canCreate() { return false; }
  override canEdit() { return false; }
  override canDelete() { return false; }
  save() { throw new Error("Read only"); }
  delete() { throw new Error("Read only"); }
}
