// Check the shared Cache policies layout.
import { MateuTest } from "@mateu-io/server/testing";

export async function check() {
  const app = MateuTest.start([], { specsDirectory: "src/main/ports/distributed/fragment-cache/specs/ui" });
  const page = await app.open("/page");
  if (!JSON.stringify(page.component).includes("/mf-cached-shared")) throw new Error("Missing /mf-cached-shared");
}
