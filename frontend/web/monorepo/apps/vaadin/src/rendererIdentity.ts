// Who calls the server (X-Mateu-Renderer): this renderer's name and its package version. Imported
// FIRST by index.ts, so it is set before mateu-ui can send its first request. The name is `vaadin`
// for the Lumo build and `vaadin-aura` for the Aura one (vite.config.ts, --mode aura).
import { setRendererIdentity } from '@infra/http/rendererIdentity.ts'

setRendererIdentity({
    name: typeof __MATEU_RENDERER_NAME__ === 'string' ? __MATEU_RENDERER_NAME__ : 'vaadin',
    version: typeof __MATEU_RENDERER_VERSION__ === 'string' ? __MATEU_RENDERER_VERSION__ : undefined,
})
