// Check partial expansion in the shared YAML layout.
import { MateuTest } from "@mateu-io/server/testing";

export async function check() {
  const app = MateuTest.start([], { specsDirectory: "src/main/resources/specs/ui" });
  const page = await app.open("/explorer/behaviour/partials/order");
  if (!JSON.stringify(page.component).includes("Postcode")) throw new Error("Partial did not expand");
}
