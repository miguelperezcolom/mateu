// Check the shared Client resolution layout.
import { MateuTest } from "@mateu-io/server/testing";

export async function check() {
  const app = MateuTest.start([], { specsDirectory: "src/main/ports/distributed/client-vs-server/specs/ui" });
  const page = await app.open("/page");
  if (!JSON.stringify(page.component).includes("/mf-fast")) throw new Error("Missing /mf-fast");
}
