# Plan de paridad con MAUI y modo estático

> **Origen (2026-10-03):** la observación de la consola de OCI (MAUI) y del JSON de configuración de sus
> páginas; una prueba en Mateu del maestro con pestañas que son páginas, en los dos renderers; la
> auditoría de cohesión visual del renderer Vaadin. Los documentos de trabajo, con el detalle y las
> referencias de fichero y línea, están fuera del repo, en `~/IdeaProjects/ec-demo1-ux/`:
> `mateu-vs-maui-gaps.md` (la matriz completa), `oci-maui-observations.md`,
> `oci-maui-config-analysis.md` y `vaadin-cohesion-audit.md`.
>
> **Objetivos:**
> 1. Mateu hace todo lo que hace MAUI.
> 2. Mateu permite interfaces 100 % estáticas: definiciones que lee el navegador, sin backend propio,
>    con los datos sacados directamente de APIs REST.
>
> **Estado:** plan vivo. Es la referencia para retomar el trabajo tras una interrupción: cada fase tiene
> casillas, rama y PR. Se actualiza en cada avance; abajo hay un registro.
>
> **Reglas:** additive-first; tests por incremento, incluidos los e2e en los dos renderers cuando hay
> UI; Redwood acompaña a cada funcionalidad, sin bloquearla; nada de recursos de Oracle en el repo, solo
> patrones.

---

## 0. Decisiones tomadas

| # | Decisión | Por qué |
|---|---|---|
| D1 | **Orden:** primero P0 (release 385). Después, P1 y la demo estática S0 en paralelo. P2 y P3 detrás, en paralelo. | P1 es el núcleo del patrón de OCI y sus fallos también bloquean el enlace directo en modo estático. S0 solo usa lo que ya existe y dice pronto qué falta de verdad. |
| D2 | **Carga de pestañas:** perezosa por defecto, con `load = EAGER` como opción. | OCI carga todo de golpe: unas 14 llamadas al abrir un recurso. EAGER permite contadores en las pestañas. |
| D3 | **Migas o «← padre»:** se elige por app. Por defecto, migas; `backLink = PARENT` (estilo OCI) en el detalle. | Las dos cosas son válidas, y las consolas de ec-demo1 ya usan migas. |
| D4 | **Expresiones:** un subconjunto seguro, con la misma gramática en TS y en Java. `js:` y `RunJS` se mantienen como vía de escape explícita. Durante una versión, el JS libre en `${…}` sigue funcionando con un aviso (modo compatible). | Quita la dependencia de `unsafe-eval` en la CSP y la ejecución de código venido de las definiciones, sin romper las apps de golpe. |
| D5 | **Tree-select con entidad propia:** paridad en Redwood del campo `@TreeSelect`, usarlo como widget de ámbito lateral (`@AppContext(position = SIDE, tree = true)`) y como filtro de listado. | Es el selector de compartimento de OCI, y el usuario lo ha pedido expresamente. |
| D6 | **Modo estático:** sin formato nuevo. El formato estático son el wire y las definiciones YAML/JSON. El exportador falla si una ruta marcada como estática necesita servidor. | Las piezas ya existen (`mateu:bundle`, el expansor del cliente, las fuentes REST); falta la capa de comportamiento del navegador. |

---

## P0 · Terminar lo abierto → release 3.0-alpha.385

- [x] #663 tabs anidados (ids por tira, pestaña activa por tira en Redwood) — fusionado (f63026f5d).
- [x] #664 chat en streaming con progreso del agente (va con ec-demo1#198 en `ia-agent`) — fusionado (cde124c69).
- [x] #665 `@Searchable` para campos de varios valores (y `@Searchable` en Redwood) — fusionado (59cad106f).
- [x] #666 parámetros de ruta de `routes.yaml` leídos del segmento correcto — fusionado (6b971ac92).
- [x] Auditoría de Vaadin, prioridades 1, 2, 3 y 10 (#669, f3c6c3725; #673, aebb0c6cb):
  - widget de la bandeja (lo que toca a Mateu: la regla de color de enlaces de la cabecera);
  - botones del chat y del tema como `vaadin-button`;
  - barra de menú en `tertiary contrast` con la sección activa marcada;
  - badges en píldora, cabecera y textos del chat.
- [x] **Acento configurable** (aprobado por el usuario, 2026-10-03): un token `--mateu-accent`, separado del primario de Lumo, configurado por app. Solo en dos sitios: una línea de 3 px bajo la franja 2 de la cabecera y el nombre de la consola en color de acento, solo en modo claro. No lleva barra junto al título ni fondo teñido: se probaron y se descartaron. Hay maquetas en `~/IdeaProjects/ec-demo1-ux/accent/`. En ec-demo1 es el rojo de la marca del hotel, `#D2232A`. Hecho en #669: `@App(accentColor)` → `--mateu-accent`.
- [x] **Chat más ancho** (C1): 440–480 px por defecto, redimensionable entre 320 y 720 px recordando el ancho de cada usuario, ⤢ a modo ancho (≈60 %) y pantalla completa en el móvil. Hecho en #673; el ancho se recuerda por navegador (`localStorage`), no por usuario en el servidor.
- [x] Documentación: quitar `@Route(parentRoute)`, que ya no existe (`annotations/route.md`, `concepts/ui-vs-route.md` y el comentario de `RouteEntry.java:43-44`). — #668 (7e9b9d4d0). Quedan unas 25 páginas con ejemplos de `@Route(...)` / `@HomeRoute`, que tampoco existen.
- [ ] Fusionar de uno en uno y regenerar los bundles al final. Release 385, subir ec-demo1 y redesplegar. Fusionado y bundles regenerados (último: #670); falta la release 385 y el redespliegue de ec-demo1.

## P1 · Maestro con pestañas que son páginas (L)

Patrón: `/customers/:id` (maestro) con pestañas `/customers/:id/orders`… Cada pestaña es una página
con URL propia, recibe el id del maestro, se carga al abrirla, tiene sus acciones y su paginación, y
funcionan la recarga, el enlace directo y atrás/adelante. La prueba está en el worktree `mateu-mdtabs`,
rama `probe/master-detail-tabs`.

- [x] Resolver la **cadena de rutas** padre → hijo con `RouteEntry.parent`: el padre consume su prefijo y pinta al hijo en su hueco. Afecta a `RouteInstanceCreator`, `AbsoluteRouteDispatcher`, `AppMenuResolver` y `DirectClassResolver`.
- [x] **Pestaña por defecto:** la primera hija, o `defaultChild:` en la entrada. Quitar el fallo de `HomeRouteResolver` y `ViewRouteResolver`.
- [x] **Parámetros** aplicados en cada petición, también cuando el cliente ya conoce la clase (`ActionInstanceCreator.instantiateWithKnownType`).
- [x] Los **parámetros del padre** llegan como contexto, no como filtros que se pueden quitar. En el listado se ven como una etiqueta de ámbito fija.
- [x] **CRUD dentro de una pestaña:** `/new` e `/{id}` relativos a su hueco, sin URL duplicada (`MultiView.pathForHistory`, `NavigateToViewActionHandler`).
- [x] `@Tab(key)` → `TabDto.routeKey`: cambiar de pestaña añade una entrada al historial también en las pestañas de la página.
- [x] `@Subresource(tab, order, help, load = EAGER | ON_OPEN)`: varios listados apilados en una pestaña, con el contexto del padre y un contador en la pestaña cuando son EAGER.
- [x] `@App/@Page(backLink = PARENT)`, con el título del padre como texto (D3).
- [x] **Redwood:** una app anidada es contenido, no la shell (`reduceContexts.mjs` ~2722), con una barra de pestañas por nivel de app.
- [x] Desactivar las trampas de `@Inline` (recarga infinita): fallar si el tipo embebido no tiene ruta y no caer al camino `DtoSupplier` dentro de un `@Tab`.
- [x] e2e con los escenarios de la prueba en los dos renderers. Demo «Record master with page tabs» y receta en `route-registry.md`.
- [x] Composición sin títulos repetidos (pantalla 10 de OCI): sin barra con una sola pestaña visible (conserva su clave y su URL); el título de una sección o listado embebido se omite si repite la pestaña o la página (`@Subresource(showTitle)`); pestañas con condición `show` (flag) y pestaña por defecto declarada. El `show` es por ahora un nombre de flag que contestan los beans `FeatureFlags` (desconocido = activo); P4 lo convertirá en expresión.
- [x] Redwood: un atrás entre pestañas después de entrar al maestro desde una fila del listado repinta. El router de VB tomaba la ruta de arranque por su URL de aplicación (`/customers/`) y leía `/customers/5` como una página suya; en modo path la shell le quita su `onpopstate` y el historial es solo de Mateu.
- [x] Redwood: una página-formulario con `@Tab(key)`/`@Subresource` conserva la barra con cualquier pestaña activa, y cada `@Subresource` a la vista se carga por su tipo y se pinta como tabla, apilados con su título y ayuda. Antes su isla se confundía con la isla anidada del check-in y la fusión vaciaba el bloque. Queda: en Redwood es una tabla de solo lectura con la primera página (sin paginación, toolbar ni acciones de fila).
- [x] Redwood: una página de solo lectura (`CustomerHistory`, sus campos llegan como textos) se pinta: el contenido manda cuando el form genérico no tiene nada que pintar (`hostContentShown`).

Hecho en `feat/routed-master-tabs`: núcleo (`RouteRegistry.chain`, `RouteChains`, `ActionInstanceCreator.mountOf`), Vaadin, Redwood y la demo `demo-vb` (paquete `mastertabs`); comprobación con `e2e/master-tabs-check.mjs`.

## P2 · Retoques de listados (S cada uno)

- [ ] `@Column(visible = false)` → columna oculta por defecto, más «Restaurar» en el selector de columnas (y selector en Redwood).
- [ ] `@Sortable` y `@DefaultSort(field, DESC)`; orden en el cliente para las filas ya cargadas.
- [ ] Selector de tamaño de página (`CrudlDto.pageSizes`).
- [ ] Acciones masivas desactivadas hasta que haya selección, agrupadas en «Actions ▾».
- [ ] `@RowAction(label, icon, disabledWhen, hiddenWhen, preset)`, evaluado por fila.
- [ ] `@Action(preset = DELETE | CREATE | …)`: icono, estilo, posición, confirmación y toast.
- [ ] `@EmptyState(title, hint, actionId)`.
- [ ] `@Copyable` y una acción automática «Copiar ID».
- [ ] `@MainFilter`: conectarlo o quitarlo. Tipos de filtro de dominio (CIDR, IP).
- [ ] Filtro de listado con árbol, usando `@TreeSelect` (D5).

## P3 · Cabecera de detalle y formularios (M)

- [ ] `@HeaderStatus` → el estado como píldora en la línea del título; `@Page(typeLabel)`; menú «Actions ▾» en la cabecera.
- [ ] `@Section(help, helpLink, collapsible, collapsed)`. Arreglar o quitar `@Accordion`, que no tiene `@Retention`.
- [ ] `@Chips(pattern, example, max)` para `List<String>`.
- [ ] `@Repeatable(min, max, addLabel, layout = CARDS | ROWS, summary)`.
- [ ] `@SelectFrom(source, multi)`: una tabla seleccionable dentro del formulario, cuya selección es el valor del campo.
- [ ] `@Creatable` en los selects.
- [ ] Pie fijo con roles de botón; «Required» como texto (`@App(requiredStyle)`).
- [ ] Validación: `@NotBlank`, `@Email` y `@Digits` en el cliente; Bean Validation en el servidor; `ValidationException` → errores por campo.
- [ ] `@TreeSelect` en Redwood (D5).

## P4 · Comportamiento y expresiones (M–L)

- [ ] **Expresiones seguras** (D4): una sola gramática en TS y Java con tests golden. Ámbitos `route`, `app` (context, flags, user), `state`, `data`, `row`, `parent` y `args`, y helpers `t()`, `len()` y `fmt()`.
- [ ] **Datos con nombre:** el resultado de una fuente va a `data.<dest>` con `loading` y `error`, y `bind: [...]` / `@RestData(refreshOn)` para volver a consultar cuando cambia una dependencia.
- [ ] **Cadenas de pasos:** `onSuccess` y `onError` con `If`, `Set` y `Refresh(target)`; abrir una ruta como panel con argumentos (panel de creación genérico).
- [ ] `OnTimer(intervalMillis, while = "…")` y respetar `times`. Navegación SPA en `NavigateTo`.
- [ ] SPI `FeatureFlags`, `@EnabledIf` y flags en el manifest. `RouteEntry.aliases` y `redirectTo`.

## P5 · Modo estático (L)

- [x] **S0 · demo estática de una porción de VCN** con e2e en Vaadin, desde bundle y desde YAML — rama `feat/static-vcn-slice` (PR en el registro). `demo/demo-static-vcn` (`java/` y `yaml/`), servida como ficheros por un servidor estático tonto, contra «el API externo» (`external-api/server.mjs`, un stand-in REST con CORS); e2e `tests/static/static-vcn.spec.ts`, proyectos `static-vcn-java` y `static-vcn-yaml`: **12/12 en verde**, y el test falla si algo llama a `/mateu/v3/**`.
  - listado sobre el API con búsqueda libre, un filtro declarado (Estado), paginación en el cliente, columna de estado y `rowRoute`;
  - detalle por `:id`, también por enlace directo;
  - **pestaña hija como ruta enlazada** (`vcns/:id/subnets`), con su listado filtrado por el id del padre: las pestañas con ruta son P1 y no están en master;
  - borrar con confirmación, `DELETE` desde el navegador, toast y listado vuelto a pedir.

  **Funcionó tal cual:** `mateu:bundle` (manifest, plantillas `:param`), las fuentes REST por nombre y el catálogo en el manifest, `@RestListing`/`@RestData`/`@RestAction` y el `restAction` de YAML con `successMessage`/`successRoute`, el filtrado y la paginación en el cliente de filas REST, la confirmación, `rowRoute`, el `data:` de una ruta (OnLoad + `__restdata__`), la búsqueda inteligente con filtros.

  **Hubo que arreglar** (todo con tests): el enlace directo en modo bundle (#557: el exportador solo exportaba la carga «fresca» —el **shell**— de cada ruta; ahora exporta también la de contenido, `contentJson`, y el cliente elige por `consumedRoute` y nunca contesta una carga de contenido con un shell; la causa real de «pinta HOME» y de shells anidados que colgaban la pestaña); el flag `staticOnly` (`-Dmateu.bundle.static=true`) con el informe de seguridad estática (`StaticSafetyCheck`: ruta no exportable, `@EyesOnly`, métodos Java sin `@RestAction`, `ActionHandler`, filas de `Listing.search`/`CrudStore`, triggers que ejecutan acciones de servidor, fuentes `proxy`, `${secret.` en una fuente directa, botones de definición sin ruta ni `restAction`); el flag `specsOnly` (las definiciones viajan crudas y el navegador las expande: hasta ahora el expansor nunca se había ejecutado en un navegador); el expansor con `AppShell`, `Form`/`FormLayout`/`FormField`, botones con `RouteLink`, envoltorio de página con `actions`/`triggers`/`data:` y los valores por defecto del listado (`pageSize`: sin él las filas salían vacías); `@RestListing(rowRoute)`; un `@RestListing` ya no dispara `search` en el servidor al cargar; el método por defecto de una anotación `@Rest*` por referencia ya no pisa el del catálogo (un `DELETE` salía como `POST`); `@Action` + `@RestAction` en el mismo método conservan la llamada REST; `@RestSource` en la raíz `@UI("")` se lee; el menú YAML con `route:` iba a la ruta derivada de la etiqueta; las rutas de `routes.yaml` con `viewModel` se exportaban como «Not found.» (classloader); una respuesta 204 vacía era «Request failed»; la columna de estado pintaba vacía una palabra suelta del API.

  **Falta para S1+** (también en la guía `java-user-manual/build/static-ui.md`): expresiones seguras y simétricas, con ámbitos `route`/`flags`/`t()` (hoy `new Function`, CSP `unsafe-eval`); datos con nombre (`data.<dest>` con `loading`/`error`) y `bind`; paginación offset o prefetch-all y orden de filas REST en el cliente; un mapa de estados declarado que viaje en el wire (`@Status(mappings)` solo se aplica en el servidor; las filas REST usan una tabla fija de palabras); cadenas de pasos (`onSuccess`/`onError`, `If`/`Set`/`Refresh`), paneles con argumentos y `OnTimer`; formularios editables con validadores en el expansor; pestañas con ruta (P1) en estático; traducciones en el cliente; el bridge de Redwood (no lee `contentJson`, ni definiciones, ni el catálogo, ni `restAction`: en estático bajo un shell es solo estructura); cliente OIDC con PKCE. Vistos de paso, sin arreglar: la cabecera de Vaadin manda todos los botones secundarios al «⋯» cuando hay título y subtítulo (y su `title` está escrito en español, «Más acciones»); `confirmationTexts` en YAML no admite `action:` (es `confirmationText`); un `@UI` Java de una sola capa necesita el indexador para que `@RestSource` y el exportador vean sus clases.
- [ ] S1: expresiones seguras y datos con nombre en el cliente, orden de filas REST y paginación prefetch-all u offset (con P4).
- [ ] S2: cadenas de pasos, `OnTimer` y progreso por elemento en el cliente.
- [ ] S3: el expansor con formularios editables, validadores, detalle y pestañas; traducciones en el cliente; flags; alias.
- [ ] S4: el bridge de Redwood con fuentes, definiciones, `restAction`, reglas y validaciones; cliente OIDC con PKCE; manifests por área.
- Seguridad: sin secretos en el navegador (el exportador falla si una fuente directa usa `${secret.`); la autorización, siempre en las APIs; guía de CORS o de proxy del mismo origen.

## P6 · Traducciones (M)

- [ ] Claves y argumentos en el wire; `t()` en el cliente; catálogo común `mateu.common.*` en todos los idiomas; traducir los textos escritos a fuego del servidor y del cliente.

## P7 · Paridad de Redwood (L, transversal)

- [ ] Tipos de campo, reglas, validaciones, barra de filtros, selector de columnas, fuentes REST, definiciones y `restAction` en el bridge. Modo oscuro.
- [ ] **Inventario del RDS Toolkit de Figma**, el sistema de diseño Redwood oficial de Oracle en la Figma Community: [RDS Toolkit – 24C](https://www.figma.com/community/file/1425260295705487251/rds-toolkit-24c) y [RDS – Icon Library](https://www.figma.com/community/file/1425259404348358543/rds-icon-library). Se trata de listar las plantillas de página, los componentes y sus variantes, y los tokens, y mapear cada uno a su equivalente en Mateu (existe, parcial o falta). Ese mapa es la lista de paridad del renderer Redwood. Antes de usar cualquier recurso hay que revisar la licencia del fichero; por defecto se toma solo como referencia de diseño.
  - Hecho el inventario del RDS Toolkit – 24C: `~/IdeaProjects/ec-demo1-ux/redwood-rds-figma-inventory.md`, con los datos en `rds/raw/`. Licencia: «Oracle Free Use Terms»; sirve como referencia de diseño y para importar por nombre, pero no se empaquetan texturas, ilustraciones ni fuentes de Oracle. El fichero tiene 78 páginas, 15 plantillas y 133 componentes públicos; en Mateu, **40 existen, 76 son parciales y 7 faltan**. Faltan del todo el botón con menú dividido, el slider de rango, el indexador, el medidor circular, la edición por sección y los chips de sugerencia. En variantes: el calendario solo tiene vista de mes; el botón no tiene CTA, peligro ni solo icono; el badge no tiene Info ni Strong/Subtle; el drawer no tiene modo inline ni popup. Unos 13 componentes de Mateu no están en `contract.json`: Avatar, Badge, Dialog, Toast, Tooltip, MenuButton, Chart, Carousel, Chip, Password, RichText, FileUpload y TreeView.
- [ ] **Iconos de Redwood** (inventario: `~/IdeaProjects/ec-demo1-ux/redwood-rds-icon-library.md`). La librería RDS tiene 2.166 iconos en 36 categorías, con tamaños 16, 20 y 24, variante sólida en 32 de ellos, y nombres en kebab-case iguales a los sufijos `oj-ux-ico-*`. No se redistribuyen los SVG: se mapean por nombre, porque Redwood usa la fuente `oj-ux-ico`. Hoy `IconKey` tiene 641 nombres `vaadin:*` y el bridge de Redwood un mapa escrito a mano de 36 entradas (`mateu-bridge.js` ~776). Tareas:
  - generar el mapa vaadin → RDS como datos: 189 nombres coinciden y se mapean solos; el resto, a mano, con un icono de reserva y un aviso para los que no tengan correspondencia;
  - admitir nombres nativos de Redwood (prefijo `rds:` o un enum generado) con el mapa inverso para Vaadin;
  - exponer el tamaño y la variante sólida del icono;
  - comprobar 5 nombres que hoy se usan y no están en RDS 24C: `bar-chart`, `close-circle`, `connection`, `login` y `logout`;
  - en el importador de Figma, convertir una instancia de icono RDS a un `Icon {name, size}` de Mateu.
- [ ] **Importar diseños RDS a Mateu:** ampliar el pipeline `design/figma/` (contract.json, el plugin y el importador de modux) para que reconozca instancias de componentes del RDS Toolkit y las convierta a componentes de Mateu. Así, un diseño hecho con el kit oficial de Redwood se importa directamente.

## P8 · Operaciones, resúmenes y apariencia (M–L)

- [ ] `@WorkRequests(source)`: una pestaña estándar con el registro de operaciones asíncronas y `BulkResult` con progreso por elemento.
- [ ] `@TimeRange(quickSelects)` como valor de ámbito de página, y gráficos con `refreshOn`.
- [ ] **Columna lateral de ámbito (D5):** varios widgets de contexto apilados bajo el menú, ampliando `@AppContext` con `position = SIDE`, `tree`, `title`, acciones de cabecera («añadir | limpiar»), texto vacío, resumen de lo aplicado, diálogo de edición y valor global o por sub-app. Ejemplos de OCI: «List scope» (compartimento en árbol) y «Tag filters».
- [ ] **Tema configurable**, un solo `theme.yaml` o `@Theme`. Crece a partir del acento de P0. En RDS, la cabecera de página tiene un eje «Theme» con 12 líneas de producto (Light, Mix, OCI, NSX, Finance, HCM, Dev Tools, Database, SCM, CX, GBU y Health). Cada una es un color de fondo de cabecera (por ejemplo, OCI `#33553c`) más una **franja de color de 12 px** (8 px por debajo de 600 px), que es la línea de la consola de OCI. Mateu tendrá presets de este estilo para los dos renderers, más la ilustración del formulario, las capas del hero y la franja superior de las tarjetas. Las imágenes las pone la app; nunca recursos de Oracle. Se adelanta a justo después de P0.
  - **Tokens de RDS Foundations** (`~/IdeaProjects/ec-demo1-ux/redwood-rds-foundations-tokens.md`):
    - Son 811 variables, con un solo modo cada una: claro y oscuro son nombres distintos. **No hay tokens de espaciado, tamaño ni radio**: se mantienen los de Mateu o se toman de `--oj-core-*` de JET.
    - Hay tres niveles de color: una paleta de 19 tonos en pasos de 10 a 190; roles semánticos (texto, borde, superficies con importancia baja, sutil o fuerte, overlay, fondo de página 0–40, roles de botón, gráficos, sombra); y rampas por componente.
    - Cada línea de producto tiene un tono (OCI = Pine, NSX = Ocean, HCM = Rose…). El paso 140 es el fondo de la cabecera.
    - Tipografía: Display, Heading, Subheading y Body; el tamaño por defecto de la interfaz es 13,75. Hay 5 sombras, de XS a XL.
    - Para el tema de Mateu, añadir lo que falta frente al bloque `lumo` de `contract.json`: texto deshabilitado y de enlace, superficies sutiles, niveles de fondo de página, roles de botón, foco, hover y scrim, la paleta de gráficos, roles tipográficos con nombre, elevación y un preset por línea de producto.
    - Pista para el importador: juntar en un token los nombres de claro y oscuro, resolver los alias y conservar la transparencia.

- [ ] Más adelante: home personalizable, mega menú con favoritos, «guardar como stack» (`@ExportRequest`) y subformularios compartidos (etiquetas, mover recurso).

## P9 · Navegación: un árbol de menú de dos niveles y montajes remotos (M–L)

Idea del usuario (2026-10-03): desde la misma app se definen los dos niveles de navegación, y el menú
de un servicio remoto se puede montar en cualquier punto del árbol. La variante de la app decide solo
cómo se pinta. El estudio previo, con la situación actual con referencias de fichero y línea, está en
`~/IdeaProjects/ec-demo1-ux/menus-and-subapps-proposal.md`.

- [x] Estudio y propuesta: `~/IdeaProjects/ec-demo1-ux/menus-and-subapps-proposal.md`.

Decisiones (2026-10-03, aprobadas por el usuario):

| # | Decisión |
|---|---|
| M1 | Los menús se combinan en el **navegador**. Cada montaje declara su **prefijo de ruta** en la shell, así que la sección activa y las migas se conocen en frío sin añadir latencia al primer pintado. El servidor solo resuelve los enlaces directos, con la caché que ya existe y eligiendo el remoto por el prefijo más largo. |
| M2 | La **etiqueta de la shell manda** si está declarada; si no, la del remoto (así se puede traducir). |
| M3 | Un tercer nivel en `HAMBURGER_SECTIONS` es un **desplegable en la franja 2**. |
| M4 | Elegir una sección en la hamburguesa **navega a la home de la sección**, como Opera. |
| M5 | Los widgets de ámbito son **por sección**, con la opción de compartir el valor, y van en la **columna lateral**. |
| M6 | `AUTO` **no** elige `HAMBURGER_SECTIONS`: es siempre opcional. |
| M7 | Nombre: `HAMBURGER_SECTIONS`, más el alias `HAMBURGER_MENU` (bien escrito) para el `HAMBURGUER_MENU` actual. |
| M8 | Registro de remotos con **anotación** (por defecto) y **`application.yaml`** (por entorno). |
| M9 | Los favoritos quedan **fuera** (P8). |
| M10 | El front office **no** es una sección del plano de datos: es otra app. |

Entregas:
1. **Sin API nueva:** que un remoto que falla no tumbe a los demás (`allSettled`, también en Vaadin), que la etiqueta de la shell mande, que las migas se conozcan en frío (prefijos) también para las entradas ocultas, y quitar el `MENU_ON_TOP` forzado. Rama `feat/menu-federation-robust`, PR #671.
   - [x] Un remoto caído es una sección caída: cada respuesta se fusiona al llegar; la sección del que falla queda atenuada, con un aviso, y se reintenta (en segundo plano y al pulsarla). Sin toast ni banda de «sin conexión». Redwood pinta el mismo estado.
   - [x] La etiqueta declarada en la shell manda (`shellLabel` en el wire). Si no se declara, manda la del remoto. ec-demo1 se deja como está: sus etiquetas repetidas ahora simplemente mandan.
   - [x] Carga en frío: cada sección remota viaja con su prefijo (`routePrefix`, el path propio del remoto, sin el del grupo), así que la sección activa y la primera miga se conocen antes de que conteste. Un enlace directo dice además de qué remoto se montó. No ha hecho falta el atributo `prefix`.
   - [x] Las secciones ocultas siguen en el árbol (sin pintarse) y sus páginas tienen migas.
   - [x] Enlaces directos en el servidor: el remoto se elige por el prefijo más largo, con la caché y los prefijos. Solo si eso no decide se pregunta a los demás, todos a la vez. Un remoto caído no tumba la petición.
   - [x] Sin `MENU_ON_TOP` forzado: manda la variante declarada. `AUTO`, y un `AppShell` fluido sin variante, eligen `MENU_ON_TOP` si hay remotos, así que nada cambia a la vista.
   - [x] Código común: `navTree.ts` en `libs/mateu`. Redwood lleva un port (`poc/navTree.mjs`), porque su bridge no puede importar TypeScript.
   - [x] Tests: core (`RemoteMenuPrefixSelectionSyncTest`), vitest (`completeMenu`, `navTree`), Redwood (`poc/test.mjs`), Playwright de federación (`menu-robustness.spec.ts`) y una comprobación de solo lectura en la consola de datos de ec1 con el bundle cambiado en el navegador.
2. **El API de montajes y secciones,** con `HAMBURGER_SECTIONS` en Vaadin y el control plane de ec-demo1 migrado.
   - [x] `AppVariant.HAMBURGER_SECTIONS` (rama `feat/hamburger-sections`), en Vaadin y Redwood. La hamburguesa abre las secciones (el primer nivel, y nada debajo); la franja 2 lleva el nombre de la sección en pantalla y su segundo nivel; un grupo del segundo nivel es un desplegable (M3). Elegir una sección navega a su home, su primera entrada que se pueda abrir (M4), y cierra la hamburguesa. Las variantes actuales no cambian.
   - [x] Sección y opción activas desde la ruta y el mismo árbol (`activeSection`, `sectionHome` en `navTree.ts`; port en `poc/navTree.mjs`). En frío, una sección remota que aún no ha contestado ya es la activa por su prefijo, y su nombre está en la franja. Manda la barra de direcciones: en un enlace directo a un remoto, la ruta seleccionada es la de DENTRO del remoto.
   - [x] Un remoto montado en el primer nivel es UNA sección conteste lo que conteste: si contesta con varias entradas (o con una sola pantalla), pasan a ser las entradas de una sección con el rótulo de la shell. Con las demás variantes se pegan como antes.
   - [x] Un remoto caído deja su sección atenuada y con su aviso en la hamburguesa; elegirla lo vuelve a pedir, sin navegar.
   - [x] `AUTO` no la elige nunca (M6). `HAMBURGER_MENU` es el alias bien escrito de `HAMBURGUER_MENU` (M7): viaja con el nombre viejo, y los renderers aceptan los dos.
   - [x] En Redwood la franja no lleva acento (como `MENU_ON_TOP`, ver el registro); el drawer de secciones es el `oj-drawer-layout` de la hamburguesa, cerrado de inicio.
   - [x] Tests: core (`AppMetadataExtractorTest`, `AppVariantWireTest`), vitest (`navTree`), Redwood (`poc/test.mjs`) y Playwright con un SUT nuevo (`fed-sections-app`, :8087; `tests/federation-sections`).
   - [x] ec-demo1: el control plane pasa a `HAMBURGER_SECTIONS` (ec-demo1 #213; necesita la release que lleve esto). Verificado en local, con la shell de control en esta rama y los servicios de ec1, en los dos renderers.
   - [ ] Queda para la entrega 3: el API de montajes (`@RemoteApp`, `subtree`, `mode`), IntelliJ y React Native.
3. **Redwood,** los widgets laterales (T11), IntelliJ y React Native.
- [ ] Un árbol de menú de dos niveles en la definición de la app. Cualquier nodo puede montar un menú remoto, entero o una parte, como sección o como opciones dentro de otra sección. Hay que resolver el orden, los permisos, la caché, la carga en frío (la sección activa y las migas se conocen antes de que responda el remoto) y un remoto caído (la sección se desactiva con un aviso; la shell no se rompe).
- [x] `AppVariant.HAMBURGER_SECTIONS`, estilo Opera Cloud: la hamburguesa lleva el primer nivel y el subheader (la franja 2) el segundo nivel de la sección activa. Las variantes actuales siguen funcionando igual.
- [ ] Las sub-apps pasan a ser secciones del mismo árbol, cada una con su menú de segundo nivel y, opcionalmente, widgets de ámbito lateral (P8). Se mantienen las apps anidadas que de verdad lo sean.
- [x] La sección y la opción activas, y las migas, salen de la ruta y del mismo árbol.
- [ ] Los dos renderers, más IntelliJ y React Native si pintan menús. Un camino de migración para las apps actuales.
- [x] **Entregable en ec-demo1:** aplicarlo al menos al control plane. Las secciones son los servicios (IA, Usuarios, Workflow, Forms, Integrations, Mapping, Customers, Registro de huéspedes, Notifications y Audit), cada una montada desde el menú remoto de su servicio, con su segundo nivel en el subheader. Después, al plano de datos.
- Va después de los arreglos de cabecera de la auditoría (P0), porque toca el mismo código: `appRenderer.ts`, `mateu-app.ts` y `renderMenu.ts`.

## P10 · Que un modelo que no conoce Mateu lo use bien (M)

Un LLM no conoce Mateu por su entrenamiento: todo lo que sabe lo saca en cada sesión del repo, de los
skills, de la documentación y de lo que prueba. El objetivo es que Mateu se explique solo a quien no lo
conoce. Hoy hay 5 skills en `.claude/skills` (`mateu`, `mateu-screen`, `mateu-scaffold`, `mateu-run` y
`mateu-federation`), `doc/public/llms.txt`, `mateu-ai-full.md`, `mateu-ai-compact.md`, el `CLAUDE.md`,
los casos de conformidad y las demos. Pero no sabemos cuánto ayudan ni si están al día.

- [ ] **Medir primero.** Una batería de 10 a 15 tareas reales, ejecutadas por un agente que solo tiene el repo, como por ejemplo:
  - un CRUD con filtros y una acción masiva;
  - un maestro con pestañas-página;
  - un asistente con validación;
  - una pantalla estática sobre un API REST;
  - montar un menú remoto.

  De cada una se mira si compila, si se ve bien en los dos renderers, los errores típicos y cuánto cuesta corregirla. El resultado es la línea base.
- [ ] **Recetario de ejemplos ejecutables:** un patrón por pantalla, cada uno con su demo y su test e2e, como referencia canónica. La guía para IA y los skills enlazan a él en lugar de a código suelto.
- [ ] **Skills como guía de decisión:** qué patrón usar, qué anotación usar y cuál evitar, las trampas conocidas (`@Inline`, parámetros que se filtran como filtros…) y un ciclo de verificación (arrancar la demo, capturar y comparar en los dos renderers).
- [ ] **Errores que enseñan:** validaciones de arranque y de exportación con mensajes que dicen qué falla y cómo arreglarlo, como el informe de seguridad estática (P5) o «este `@Inline` no tiene ruta» (P1).
- [ ] **Mantenerlo al día con un control automático:** cada PR que añade una anotación o un patrón actualiza la guía, los skills y el recetario. Se repite la batería del primer punto para ver si mejora.

---

## Registro

| Fecha | Qué |
|---|---|
| 2026-10-03 | Plan escrito; después se añaden P9 (navegación de dos niveles y montajes remotos) y P10 (Mateu entendible por un modelo que no lo conoce). Mateu 384 publicado y desplegado en ec1 (paginado de Vaadin). PRs abiertos: #663, #664, #665 y #666. |
| 2026-10-03 | Acento configurable y chat más ancho, aprobados (P0); inventario del RDS Toolkit hecho (P7); el tema configurable se adelanta (P8). |
| 2026-10-03 | P9, entrega 1 (PR #671): un remoto caído deja solo su sección no disponible, manda la etiqueta de la shell, la sección y la primera miga se conocen en frío (también en las ocultas), los enlaces directos se resuelven por el prefijo más largo y ya no se fuerza `MENU_ON_TOP`. Verificado en Vaadin (SUT de federación y consola de datos de ec1, de solo lectura) y en Redwood (tests de node). |
| 2026-10-03 | P5 · S0 hecho (rama `feat/static-vcn-slice`): `demo/demo-static-vcn` desde Java y desde YAML, sin backend, 12/12 e2e; arreglado el enlace directo en modo bundle (#557: faltaba la carga de contenido); `staticOnly` con informe de seguridad estática y `specsOnly`; guía «100 % static UI». Lo que falta para S1–S4, en la sección P5. |
| 2026-10-03 | P1 en `feat/routed-master-tabs`: cadena de rutas, pestaña por defecto, parámetros en cada petición, ámbito fijo, CRUD dentro de una pestaña, `@Tab(key)`, `@Subresource`, `backLink = PARENT`, `@RowRoute`, flags de pestaña, Redwood con niveles de app, trampas de `@Inline`. Quedan tres huecos de Redwood (ver P1). |
| 2026-10-03 | P0 fusionado en master, de uno en uno y con los bundles regenerados en cada PR: #667, #666, #663, #664, #665, #669, #673, #671, #672, #674, #676 (alertas CodeQL 1208/1209 cerradas), #668 y #670. #672 necesitó un arreglo de CI: los proyectos `static-vcn-*` solo se listan con `STATIC_VCN` bajo CI. Pendiente: release 3.0-alpha.385 y redesplegar ec-demo1. |
| 2026-10-03 | Editor visual: pasada de calidad medida (rama `feat/visual-editor-quality`). 12 tareas de autor con Playwright: de 0/12 a 12/12. Arreglos: la tabla de rutas ya no pierde `data`/`children`/`defaultChild`, se conservan los comentarios al guardar, lienzo con el renderer Vaadin y las fuentes REST del proyecto, slots (columnas, filtros, pestañas…), deshacer/rehacer, renombrado con referencias, pestaña Acciones, editor de `sources.yaml` y vista sin backend. Primera ejecución real del host de VS Code (8/8). Informe en `ec-demo1-ux/visual-editor/evaluation.md`. |
| 2026-10-03 | P1, los tres huecos de Redwood cerrados (rama `fix/redwood-master-tabs`): atrás tras entrar por una fila, páginas-formulario con pestañas y `@Subresource`, y páginas de solo lectura. `e2e/master-tabs-check.mjs` ampliado (fila → pestaña → atrás, las dos clases de página): Vaadin 20/20, Redwood 18/18. |
| 2026-10-03 | Redwood: `MENU_ON_TOP` en subcabecera, como Vaadin desde 385 (rama `feat/redwood-menu-subheader`). La cabecera oscura se queda con el logo, el chat, la bandeja y el usuario; debajo, una banda clara con el título de la consola y las secciones (los grupos, en desplegables `oj-menu`), con la sección en pantalla subrayada. `@App(accentColor)` pinta una línea de 3px bajo la banda y el título en el color de acento. Se mantienen las secciones no disponibles de #671. `TABS` (front office) y `HAMBURGUER_MENU` no cambian. Verificado en rw y rw-console de ec1, de solo lectura y con el bundle cambiado en el cliente; capturas en `ec-demo1-ux/rw-subheader/`. Redwood sigue sin modo oscuro. |
| 2026-10-03 | Listados filtrables desde la URL (rama `feat/listing-filters-from-url`): `?ids=A,B` es un filtro reservado del framework en todo listado (store en AutoCrud, `SearchRequest.ids()` en los escritos a mano, recorte de la página como red de seguridad); cada filtro declarado se pone por su nombre (`q` = `searchText`); la misma ruta con otra query aplica exactamente esa query (Vaadin y Redwood) y la URL sigue a los filtros; la entrada de menú lleva el descriptor del listado (`listing`) y el chat lo pasa al agente; los enlaces relativos del chat navegan dentro de la app. Arreglada la query duplicada en `homeRoute` (`?status=X?status=X`). Verificado con el SUT de federación y en ec1 (solo lectura, bundle sustituido). |
| 2026-10-03 | Cola de la 386 fusionada en master, de uno en uno, al día con master y con CI verde (e2e, backend-tests, frontend-lib, bundle-freshness) en cada PR: #678 (editor visual: pasada de calidad), #679 (`accentColor` y `backLink` de la AppShell en YAML y en el editor visual), #680 (rueda inmediata en el foldout de Vaadin), #690 (los tres huecos P1 de Redwood), #693 (Redwood: `MENU_ON_TOP` en subcabecera), #691 (listados filtrables desde la URL, `?ids=`, el menú lo explica), #694 (seguridad C1/H1/H2: solo tipos expuestos, solo acciones declaradas, los datos nunca se evalúan como plantilla; bundles regenerados desde un `npm ci` limpio), #689 (caché de los estáticos de Mateu en vez del `no-store` de Spring Security) y los PR de la revisión: #684 (correcciones de backend), #686 (reflexión cacheada, caché YAML acotada), #683 (endurecimiento de seguridad), #685 (higiene de CI y suites que no corrían), #688 (código muerto), #682 (renderer de referencia y `pyyaml`), #687 (contratos de los adaptadores; e2e de MVC, Quarkus y Helidon en local: 870/870) y #681 (documentación sin `@Route`/`@HomeRoute`). La 386 se cortó en #693; el resto sale en 387/388. |
| 2026-10-03 | Redwood: la subcabecera de `MENU_ON_TOP` ya no lleva el acento (rama `fix/redwood-subheader-no-accent`). Ni título en el color de `@App(accentColor)` ni línea bajo la banda: fondo de contenido, texto primario y separador, los tokens neutros de Redwood. El acento deja de llegar a la shell de Redwood. Vaadin conserva su acento. Además, el FAB de Ask Oracle se coloca y escala según el formato de la página: en `fixed`, con el borde de la columna fija; en `fullWidth` y `edgeToEdge`, con el margen de página de RDS (24px, 48px desde 1440px); tamaño LG/MD/SM (72/52/44px) por punto de ruptura, como el `AO` del Figma. Sigue al formato al navegar. Verificado en rw y rw-console de ec1, de solo lectura y con el bundle cambiado en el cliente; capturas en `ec-demo1-ux/rw-noaccent/` y `ec-demo1-ux/rw-ao-fab/`. |
| 2026-10-03 | P9, entrega 2 (rama `feat/hamburger-sections`): `AppVariant.HAMBURGER_SECTIONS` en Vaadin y Redwood, estilo Opera Cloud. La hamburguesa lleva las secciones, la franja 2 el segundo nivel de la sección en pantalla (y un grupo, en desplegable), elegir una sección lleva a su home, y la sección se conoce en frío por el prefijo. Un remoto montado arriba es una sección aunque conteste con varias entradas. `HAMBURGER_MENU` como alias; `AUTO` no la elige. SUT nuevo `fed-sections-app` (:8087) con su Playwright; el control plane de ec-demo1 migrado en ec-demo1 #213, verificado en local contra los servicios de ec1 en los dos renderers. Capturas en `ec-demo1-ux/hamburger-sections/`. |
