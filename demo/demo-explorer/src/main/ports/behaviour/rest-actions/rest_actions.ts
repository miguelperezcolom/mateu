// Check the page response in the shared YAML layout.
import { MateuTest } from "@mateu-io/server/testing";

export async function check() {
  const app = MateuTest.start([], { specsDirectory: "src/main/resources/specs/ui" });
  const page = await app.open("/explorer/behaviour/rest-actions/notes");
  if (!JSON.stringify(page.component).includes("saveNote")) throw new Error("Missing saveNote");
}
