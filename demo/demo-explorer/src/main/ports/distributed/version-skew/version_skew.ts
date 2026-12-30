// Check the shared Stock monitor layout.
import { MateuTest } from "@mateu-io/server/testing";

export async function check() {
  const app = MateuTest.start([], { specsDirectory: "src/main/ports/distributed/version-skew/specs/ui" });
  const page = await app.open("/page");
  if (!JSON.stringify(page.component).includes("/stock")) throw new Error("Missing /stock");
}
