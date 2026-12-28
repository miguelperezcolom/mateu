// Check the page response in the shared YAML layout.
import { MateuTest } from "@mateu-io/server/testing";

export async function check() {
  const app = MateuTest.start([], { specsDirectory: "src/main/resources/specs/ui" });
  const page = await app.open("/explorer/behaviour/sample-data/forecast");
  if (!JSON.stringify(page.component).includes("Forecast")) throw new Error("Missing Forecast");
}
