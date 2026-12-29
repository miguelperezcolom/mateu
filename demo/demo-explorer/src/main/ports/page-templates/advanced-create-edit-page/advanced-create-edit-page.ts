// Check the template emitted for the shared YAML layout.
import { MateuTest } from "@mateu-io/server/testing";

export async function check() {
  const app = MateuTest.start([], { specsDirectory: "src/main/resources/specs/ui" });
  const page = await app.open("/explorer/page-templates/advanced-create-edit-page/artwork-new");
  const metadata = page.component.metadata as { template?: { type: string } };
  if (metadata.template?.type !== "AdvancedCreateEditPage") throw new Error("Expected AdvancedCreateEditPage");
}
