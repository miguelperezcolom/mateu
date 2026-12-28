// Edit the wall label and keep the last saved copy in memory.
import { AutoEditableView, required, ui } from "@mateu-io/server";

class WallLabel {
  @required() title = "Water Lilies";
  artist = "Claude Monet, 1906";
  text = "The horizon has gone: only water, reflected sky and the flowers remain.";
}

let stored = new WallLabel();

@ui("editable-view")
export class WallLabelView extends AutoEditableView<WallLabel> {
  load() { return Object.assign(new WallLabel(), stored); }
  persist(label: WallLabel) { stored = Object.assign(new WallLabel(), label); }
}
