// Offer a light or dark theme on the app header.
import { app, menuItem, ui, title, readOnly } from "@mateu-io/server";

@ui("/sample")
@title("Dark or light")
@readOnly()
export class Sample {
  name = "Ada Lovelace";
  role = "Analyst";
}

@ui("/theme-toggle")
@app("Theme toggle demo", { themeToggle: true })
export class ThemeDemoApp {
  @menuItem({ label: "Sample", view: Sample })
  sample(): void {}
}
