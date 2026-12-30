// Check the shared Help Center layout.
import { MateuTest } from "@mateu-io/server/testing";

export async function check() {
  const app = MateuTest.start([], { specsDirectory: "remotes/static-remote/src/main/resources/specs/ui" });
  const page = await app.open("/faq");
  if (!JSON.stringify(page.component).includes("Frequently asked questions")) throw new Error("Missing Frequently asked questions");
}
