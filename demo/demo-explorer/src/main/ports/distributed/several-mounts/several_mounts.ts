// Check the shared Welcome screens layout.
import { MateuTest } from "@mateu-io/server/testing";

export async function check() {
  const app = MateuTest.start([], { specsDirectory: "src/main/ports/distributed/several-mounts/specs/ui" });
  const page = await app.open("/page");
  if (!JSON.stringify(page.component).includes("/yaml-mount")) throw new Error("Missing /yaml-mount");
}
