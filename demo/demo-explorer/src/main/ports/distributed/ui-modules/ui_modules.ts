// Check the shared Helpdesk module layout.
import { MateuTest } from "@mateu-io/server/testing";

export async function check() {
  const app = MateuTest.start([], { specsDirectory: "src/main/ports/distributed/ui-modules/specs/ui" });
  const page = await app.open("/page");
  if (!JSON.stringify(page.component).includes("/helpdesk")) throw new Error("Missing /helpdesk");
}
