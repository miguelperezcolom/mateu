// Check the page response in the shared YAML layout.
import { MateuTest } from "@mateu-io/server/testing";

export async function check() {
  const app = MateuTest.start([], { specsDirectory: "src/main/resources/specs/ui" });
  const page = await app.open("/explorer/behaviour/route-scopes/planet");
  if (!JSON.stringify(page.component).includes("state.climate")) throw new Error("Missing state.climate");
}
