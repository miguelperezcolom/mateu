// The shared YAML definition, with its ${i18n.…} texts resolved by this server.
import { MateuTest } from "@mateu-io/server/testing";

export async function check() {
  const app = MateuTest.start([], { specsDirectory: "src/main/resources/specs/ui" });
  const page = await app.open("/explorer/behaviour/i18n/page");
  if (!JSON.stringify(page.component).includes("A page written in YAML")) throw new Error("Missing translated title");
}
