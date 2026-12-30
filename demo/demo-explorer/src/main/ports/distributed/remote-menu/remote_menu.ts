// Check the shared Federated console layout.
import { MateuTest } from "@mateu-io/server/testing";

export async function check() {
  const app = MateuTest.start([], { specsDirectory: "src/main/ports/distributed/remote-menu/specs/ui" });
  const page = await app.exchange({ route: "" });
  if (!JSON.stringify(page).includes("/inventory")) throw new Error("Missing /inventory");
}
