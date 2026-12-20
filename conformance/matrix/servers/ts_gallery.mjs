// The component gallery served by the TypeScript port (conformance/matrix/README.md): no view
// classes, every screen is a YAML definition read from MATEU_SPECS_DIR. MATEU_UI = a renderer jar
// (or its static/) to serve the page too. Needs backend/typescript built (npm ci && npm run build).
//
//   MATEU_SPECS_DIR=conformance/matrix/specs/ui PORT=18832 node conformance/matrix/servers/ts_gallery.mjs
import { MateuHttp } from '../../../backend/typescript/dist/index.js';
import { mateuNodeServer } from '../../../backend/typescript/dist/adapters/node.js';

const port = Number(process.env.PORT ?? 18832);
const mateu = new MateuHttp([], { title: 'Mateu gallery (TypeScript)' });
mateuNodeServer(mateu).listen(port, () => console.log(`gallery (TypeScript) on http://localhost:${port}`));
