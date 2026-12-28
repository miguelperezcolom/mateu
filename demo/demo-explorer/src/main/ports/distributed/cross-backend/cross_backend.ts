// Check the shared Sales reports layout.
import { MateuTest } from "@mateu-io/server/testing";

export async function check() {
  const app = MateuTest.start([], { specsDirectory: "src/main/ports/distributed/cross-backend/specs/ui" });
  const page = await app.open("/page");
  if (!JSON.stringify(page.component).includes("/reports/sales")) throw new Error("Missing /reports/sales");
}
