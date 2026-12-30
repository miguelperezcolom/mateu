// Pick a bed and a floor, then choose an alternative floor with radio buttons.
import { button, enumOf, Message, title, ui, useRadioButtons } from "@mateu-io/server";

enum Bed { SINGLE = "SINGLE", DOUBLE = "DOUBLE", TWIN_BEDS = "TWIN_BEDS" }
enum Floor {
  GROUND = "GROUND", FIRST = "FIRST", SECOND = "SECOND",
  THIRD = "THIRD", FOURTH = "FOURTH", TOP = "TOP",
}

@ui("room-preferences")
@title("Room preferences")
export class RoomPreferences {
  @enumOf(Bed) bed = Bed.DOUBLE;
  @enumOf(Floor) floor = Floor.FIRST;
  @enumOf(Floor) @useRadioButtons() alternativeFloor?: Floor;

  @button("Save")
  save() { return new Message(`Bed ${this.bed}, floor ${this.floor}`); }
}
