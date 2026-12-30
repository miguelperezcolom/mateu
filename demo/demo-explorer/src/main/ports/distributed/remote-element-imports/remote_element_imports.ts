// Check the shared Remote element layout.
import { MateuTest } from "@mateu-io/server/testing";

export async function check() {
  const app = MateuTest.start([], { specsDirectory: "src/main/ports/distributed/remote-element-imports/specs/ui" });
  const page = await app.open("/page");
  if (!JSON.stringify(page.component).includes("/element")) throw new Error("Missing /element");
}
