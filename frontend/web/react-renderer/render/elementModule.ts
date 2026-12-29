/**
 * Where an Element's `import` module lives, as libs/mateu's `moduleUrlFor`: a root-relative url
 * (`/acme/graph.js`) means "on the server that sent this screen". For a screen of a REMOTE app (a
 * federated section, on its own `baseUrl`) that is the remote's origin, not the page's — where it
 * answers 404. An absolute or protocol-relative url, and the app's own screens, stay as they are.
 */
export function elementModuleUrl(
  moduleUrl: string,
  screen: { baseUrl: string; isRoot: boolean },
): string {
  if (screen.isRoot || !moduleUrl.startsWith('/') || moduleUrl.startsWith('//')) return moduleUrl
  try {
    return new URL(screen.baseUrl).origin + moduleUrl
  } catch {
    // a relative base: an app mounted on the page's own server
    return moduleUrl
  }
}
