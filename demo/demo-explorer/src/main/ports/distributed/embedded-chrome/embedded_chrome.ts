// Check the shared Page headers layout.
import { MateuTest } from "@mateu-io/server/testing";

export async function check() {
  const app = MateuTest.start([], { specsDirectory: "src/main/ports/distributed/embedded-chrome/specs/ui" });
  const page = await app.open("/page");
  if (!JSON.stringify(page.component).includes("COMPACT")) throw new Error("Missing COMPACT");
}
