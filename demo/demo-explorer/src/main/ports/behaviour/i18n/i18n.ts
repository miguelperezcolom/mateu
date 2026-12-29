// Document the untranslated title returned by this server.
import { MateuTest } from "@mateu-io/server/testing";

export async function check() {
  const app = MateuTest.start([], { specsDirectory: "src/main/resources/specs/ui" });
  const page = await app.open("/explorer/behaviour/i18n/page");
  if (!JSON.stringify(page.component).includes("${i18n.explorer.i18n.yamlTitle}")) throw new Error("Missing ${i18n.explorer.i18n.yamlTitle}");
}
