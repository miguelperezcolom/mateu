// Compare the same eight planets as cards, a list and a master-detail view.
import { Listing, title, ui } from "@mateu-io/server";

class Planet {
  name = "";
  type = "";
  distanceAu = 0.0;
  moons = 0;
}

const rows = [
  Object.assign(new Planet(), { name: "Mercury", type: "Rocky", distanceAu: 0.39, moons: 0 }),
  Object.assign(new Planet(), { name: "Venus", type: "Rocky", distanceAu: 0.72, moons: 0 }),
  Object.assign(new Planet(), { name: "Earth", type: "Rocky", distanceAu: 1.0, moons: 1 }),
  Object.assign(new Planet(), { name: "Mars", type: "Rocky", distanceAu: 1.52, moons: 2 }),
  Object.assign(new Planet(), { name: "Jupiter", type: "Gas giant", distanceAu: 5.2, moons: 95 }),
  Object.assign(new Planet(), { name: "Saturn", type: "Gas giant", distanceAu: 9.54, moons: 146 }),
  Object.assign(new Planet(), { name: "Uranus", type: "Ice giant", distanceAu: 19.2, moons: 28 }),
  Object.assign(new Planet(), { name: "Neptune", type: "Ice giant", distanceAu: 30.06, moons: 16 }),
];

@ui("grid-layouts")
@title("Planets as cards")
export class Planets extends Listing(Planet) {
  search() { return rows; }
  override gridLayouts() { return ["cards", "list", "masterDetail"]; }
}
