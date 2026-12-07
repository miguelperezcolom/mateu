// The demo on node:http: `npm run demo` (MATEU_UI=<mateu-vaadin jar> to also serve the web page).
import { MateuHttp } from "../../src/index.js";
import { mateuNodeServer } from "../../src/adapters/node.js";
import { ContactForm, Products, Shell } from "./views.js";

const port = Number(process.env["PORT"] ?? 8080);
const mateu = new MateuHttp([Shell, Products, ContactForm], { title: "Mateu demo" });
mateuNodeServer(mateu).listen(port, () => console.log(`Mateu demo on http://localhost:${port}`));
