// Check the shared Identity echo layout.
import { MateuTest } from "@mateu-io/server/testing";

export async function check() {
  const app = MateuTest.start([], { specsDirectory: "src/main/ports/distributed/identity-across-remotes/specs/ui" });
  const page = await app.open("/page");
  if (!JSON.stringify(page.component).includes("/id-none")) throw new Error("Missing /id-none");
}
