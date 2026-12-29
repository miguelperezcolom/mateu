// The two markers use latitude and longitude in degrees.
import { type ComponentProps, fluent, type wire, ui } from "@mateu-io/server";

const Map = fluent<ComponentProps & Omit<wire.MapDto, "type">>("Map");

@ui("paris-museums")
export class ParisMuseums {
  component() {
    return new Map({
      style: "height: 22rem;",
      markers: [
        { id: "louvre", latitude: 48.8606, longitude: 2.3376, label: "Louvre" },
        { id: "orsay", latitude: 48.8600, longitude: 2.3266, label: "Musée d'Orsay" },
      ],
    });
  }
}
