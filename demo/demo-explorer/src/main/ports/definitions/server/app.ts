// Serve the shared definitions from the demo directory.
import { MateuHttp } from "@mateu-io/server";
import { mateuNodeServer } from "@mateu-io/server/node";

const server = new MateuHttp([], { specsDirectory: "src/main/resources/specs/ui" });
mateuNodeServer(server).listen(8594, "127.0.0.1");
