// A minimal Mateu app on Node's http server.
//
//   npm install && npm start      → the sync API on http://localhost:8080
//   MATEU_UI=mateu-vaadin-<version>.jar npm start   → + the web page at http://localhost:8080
import { MateuHttp } from "@mateu-io/server";
import { mateuNodeServer } from "@mateu-io/server/node";
import { Home, Products, Shell } from "./views.js";

export const mateu = new MateuHttp([Shell, Home, Products], { title: "My app" });

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop()!)) {
  const port = Number(process.env["PORT"] ?? 8080);
  mateuNodeServer(mateu).listen(port, () => console.log(`Mateu app on http://localhost:${port}`));
}
