// Check the title of the shared gallery page.
import { MateuTest } from "@mateu-io/server/testing";

export async function check() {
  const app = MateuTest.start([], { specsDirectory: "../../conformance/matrix/specs/ui" });
  const page = await app.open("/gallery/overview");
  if (!JSON.stringify(page.component).includes("Overview")) throw new Error("Unexpected gallery page");
}
