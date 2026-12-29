// Serve the federated console and its four remote menus.
import { MateuHttp } from "@mateu-io/server";
import { mateuNodeServer } from "@mateu-io/server/node";

const server = new MateuHttp([], { specsDirectory: "src/main/ports/distributed/remote-menu/specs/ui" });
mateuNodeServer(server).listen(8594, "127.0.0.1");
