// Choose a region at any level and an island from the leaves.
import { Message, button, title, treeSelect, ui } from "@mateu-io/server";

@ui("destination")
@title("Destination")
export class DestinationPicker {
  @treeSelect() region = "";
  @treeSelect({ leavesOnly: true }) island = "";

  options() {
    const leaf = (name: string) => ({ value: name.toLowerCase(), label: name });
    return [
      { value: "es", label: "Spain", children: [
        { value: "baleares", label: "Balearic Islands", children: [leaf("Mallorca"), leaf("Menorca")] },
        { value: "canarias", label: "Canary Islands", children: [leaf("Tenerife"), leaf("Lanzarote")] },
      ] },
      { value: "pt", label: "Portugal", children: [leaf("Madeira"), leaf("Azores")] },
    ];
  }
  @button("Go")
  go() { return new Message(`Region: ${this.region} · island: ${this.island}`); }
}
