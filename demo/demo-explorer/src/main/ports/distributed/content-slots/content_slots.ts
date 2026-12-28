// Check the shared Content slots layout.
import { MateuTest } from "@mateu-io/server/testing";

export async function check() {
  const app = MateuTest.start([], { specsDirectory: "src/main/ports/distributed/content-slots/specs/ui" });
  const page = await app.open("/page");
  if (!JSON.stringify(page.component).includes("No news today")) throw new Error("Missing No news today");
}
