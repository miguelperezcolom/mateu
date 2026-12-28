// The mount declares two menu entries for the museum.
import { app, menuItem, ui } from "@mateu-io/server";

@ui("/collection")
export class Collection {
  artwork = "Sunflowers";
}

@ui("/visitors")
export class Visitors {
  count = 42;
}

@ui("/museum-app")
@app("City Museum")
export class MuseumApp {
  @menuItem({ label: "Collection", view: Collection })
  collection(): void {}

  @menuItem({ label: "Visitors", view: Visitors })
  visitors(): void {}
}
