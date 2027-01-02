# NOTICE — Renderer de Mateu sobre Oracle Visual Builder / Redwood

Este directorio (`frontend/web/monorepo/apps/redwood/`) contiene el renderer de Mateu construido sobre Oracle
Visual Builder y el Redwood Design System. Este NOTICE aclara qué se publica bajo la
licencia de Mateu, qué pertenece a Oracle, y qué necesita un usuario para ejecutarlo.

## Qué se publica aquí (licencia de Mateu)

Todo el código de autoría propia de este directorio se publica bajo la licencia de
Mateu (ver `LICENSE.txt` en la raíz del repositorio):

- `poc/` — el bridge (`reduceContexts.mjs`, `transport.mjs`, `make-amd.mjs`)
  y sus tests de contrato sobre wire real (`test.mjs`, `fixtures/`).
- En `webApps/vbredwoodapp/` — las action chains de Mateu
  (`*-chains/*.js` salvo las señaladas abajo), el markup declarativo de las páginas
  (`main-start-page.html`, `shell-page.html` en su composición), los descriptores
  JSON de la aplicación y `resources/css/app.css` (punto de estilos propio,
  mínimo y documentado) y `resources/js/mateu-bridge.js` (generado desde
  `poc/` por `make-amd.mjs`).

### El jar de renderer (`io.mateu:mateu-redwood`)

El módulo Maven `backend/shared/frontend/redwood` empaqueta como recursos estáticos el
**build optimizado de la propia app VB** (`build/optimized/webApps/vbredwoodapp`, copiado por
`scripts/copy.mjs`): el código de autoría propia listado arriba, y nada más. La página que sirve
(`static/_index.html`) tampoco es el `index.html` del build: `scripts/copy.mjs` escribe la página
propia de Mateu (`scripts/index-page.mjs`) y del build solo lee datos —las URLs del CDN del tema y de
los scripts del runtime, los valores de configuración del runtime y el mapa de bundles de módulos—,
así que en el jar no viaja marcado de la tooling de Visual Builder ni de su plantilla starter. El jar
**no vendoriza ningún artefacto de `static.oracle.com`**: JET, los componentes Spectra
(`oj-sp-*`) y el visual-runtime se referencian por URL y se cargan del CDN de Oracle en tiempo
de ejecución, exactamente igual que en una app VB alojada en Oracle.

### El componente embebido (`mateu-ui-<versión>.zip`)

`npm run build` genera también el JET Custom Component `<mateu-ui>` (`build/embedded/`, lo produce
`poc/make-embedded.mjs` a partir de los ficheros de arriba y de `embedded/mateu-ui/`). Contiene
**solo código de Mateu** — ningún fichero de Oracle: JET, el tema Redwood, los componentes Spectra y
el Core Pack son los que ya carga la aplicación ANFITRIONA. Importado en una aplicación de Oracle
Visual Builder, se ejecuta íntegramente bajo el acuerdo con Oracle de esa aplicación. En una página
que no tenga configuradas las rutas de módulo `oj-sp`/`oj-dynamic`/`oj-oars` (una página JET sin
VB), el componente las apunta al CDN de Oracle — por URL, nunca copiadas.

## Qué pertenece a Oracle

### 1. Oracle JET y el tema Redwood — UPL 1.0 (open source)

Oracle JavaScript Extension Toolkit (JET), incluido el tema Redwood (CSS, fuentes e
imágenes que su tooling distribuye), se licencia bajo la
[Universal Permissive License v1.0](https://www.oracle.com/downloads/licenses/upl-license1.html),
compatible con la licencia de Mateu. Este repositorio no vendoriza JET en este
directorio (se resuelve por npm/CDN); si en el futuro se empaquetara (p. ej. en un
jar de renderer), deben incluirse su `LICENSE.txt` y `THIRDPARTYLICENSE.txt` tal como
exige la UPL.

Copyright (c) Oracle and/or its affiliates.

### 2. Spectra UI (`oj-sp-*`), Visual Builder runtime y galería de ilustraciones — NO open source

Los componentes Spectra (`oj-sp-*`, servidos desde
`https://static.oracle.com/cdn/spectra-ui/...`), el runtime de Visual Builder
(`visual-runtime.js`) y los assets de la galería (`https://static.oracle.com/cdn/fnd/gallery/...`,
p. ej. las ilustraciones del welcome banner) son propiedad de Oracle y **no** tienen
licencia pública de redistribución. Este repositorio **no los redistribuye**: la
aplicación los referencia en tiempo de ejecución desde el CDN de Oracle, y tanto
`node_modules/` como el resultado de build (`build/`) están excluidos del control de
versiones.

**Regla del proyecto: no vendorizar ningún artefacto de `static.oracle.com`.**
Todo lo de Oracle que no sea UPL se referencia por URL, nunca se copia al repositorio
ni a artefactos publicados.

### 3. Tooling de build de Visual Builder

`@oracle/grunt-vb-build` y `@oracle/grunt-vb-audit` se descargan del CDN de Oracle
durante `npm install` (ver `package.json`) bajo los términos de Oracle. No se
redistribuyen con este repositorio.

### 4. Scaffolding del starter de Visual Builder — no queda ninguno

No queda ningún fichero de la plantilla starter que genera la tooling de Visual Builder, ni en las
fuentes ni en el jar. `webApps/vbredwoodapp/index.html` (la página de desarrollo de la que parten
`npm run serve` / `npm run build`) se ha escrito también desde cero como código de Mateu; solo
conserva las dos directivas que lee el build de VB para inyectar el arranque del runtime. Antes, el
resto de ficheros que aportaba la plantilla —los módulos vacíos de app, flujo y página, las chains de
toast y banda de mensajes, el `Gruntfile.js`— ya se habían reescrito desde cero, y
`pages/shell-page.js` lleva la cabecera de Mateu.

Lo que el build de VB sigue GENERANDO en `build/` (su propio `index.html` con el arranque inyectado,
los intermedios `ojcss.js` / `ojL10n.js`, `build-info.json`, los source maps y el bundle sin
minificar) es salida de la herramienta que nunca se redistribuye: `scripts/copy.mjs` lo deja todo
fuera del jar. El bundle que sí viaja (`bundles/vb-app-bundle.js`) son los módulos propios de la app
concatenados por el build, con los envoltorios AMD del optimizador alrededor.

La marca: por defecto el FAB del shell es neutro («Search» con la lupa). El aspecto de «Ask Oracle»
solo aparece si la app lo pide con `@App(askLabel, askIcon)`.

## Terceros que no son de Oracle

- **Leaflet 1.9.4** (BSD-2-Clause, © Volodymyr Agafonkin y colaboradores): pinta el componente
  `Map`, porque JET no tiene mapa de calles (`oj-thematic-map` pinta geografía GeoJSON, no
  teselas). Igual que JET, **no se vendoriza**: `poc/map.mjs` lo carga de cdnjs
  (`cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/`) la primera vez que una pantalla pinta un mapa.
- **highlight.js 11.11.1** (BSD-3-Clause, © 2006 Ivan Sagalaev y colaboradores): los colores del
  componente `Code` y de los bloques de código en Markdown. Como Leaflet, **no se incluye**:
  `poc/codeView.mjs` lo carga desde cdnjs, con hash de integridad, la primera vez que hay código en
  pantalla; sin él el código se lee igual, en un solo color.
- **Teselas de OpenStreetMap** (`tile.openstreetmap.org`, datos © colaboradores de OpenStreetMap,
  ODbL): las mismas que usa el `<mateu-map>` del renderer web, y solo el VALOR POR DEFECTO. Su
  política de uso no admite tráfico intensivo de producción; un despliegue con carga real debe
  apuntar a un proveedor de teselas propio o contratado, y eso se configura por mapa en el wire:
  `Map.tileUrl` (plantilla de Leaflet) + `Map.attribution` (`tileLayerOf` en `poc/map.mjs`).

- **El módulo offline** (`_redwood/resources/offline/` en el jar, construido desde libs/mateu en
  `offline-module/` — `npm run offline`): **incluido en el jar**, se carga solo para una app con datos
  offline. Lleva **SQLite compilado a WebAssembly** (`@sqlite.org/sqlite-wasm`, Apache-2.0 / dominio
  público), **Lit** (`lit`, `lit-html`, `lit-element`, `@lit/reactive-element`, BSD-3-Clause) y
  **nanoid** (MIT); sus licencias viajan a su lado en `THIRD-PARTY-LICENSES.txt`.

## Qué necesita quien lo ejecute

Este renderer está diseñado para aplicaciones de Oracle Visual Builder **alojadas en
Oracle** (VB Studio / Visual Builder / Oracle Integration / extensiones de Fusion
Apps). En desarrollo local, los componentes y el runtime se cargan del CDN de Oracle;
en producción, el uso de Visual Builder y de los componentes Spectra está sujeto a
los términos del servicio de Oracle correspondiente (la entitlement de Visual
Builder que el usuario ya tiene por su suscripción). Piénsese en este renderer como
en un conector: el código es libre; el servicio al que se conecta, no.

**Un mirror del CDN de Oracle.** Una organización que no puede (o no quiere) cargar el runtime de
Oracle desde `static.oracle.com` puede alojar su propia copia y fijar `mateu.oracle-cdn.url`: el
servidor apunta entonces la página a ese mirror, y el renderer lo sigue para todo lo que carga. La
copia es de la ORGANIZACIÓN, y si puede hacerla es cosa suya con Oracle: JET y el tema Redwood son
UPL, pero Spectra, el runtime de Visual Builder y la galería no tienen licencia pública de
redistribución, así que alojarlos requiere que su acuerdo con Oracle lo permita. Mateu solo aporta el
ajuste; este repositorio y sus jars siguen sin contener nada de `static.oracle.com`. Ver la guía *Serving Oracle's CDN from your own
mirror* (`doc/src/content/docs/deploy/oracle-cdn-mirror.md`).

## Marcas

Oracle, Oracle JET, Redwood y Visual Builder son marcas de Oracle y/o sus filiales.
Este proyecto no está afiliado a Oracle ni respaldado por Oracle.
