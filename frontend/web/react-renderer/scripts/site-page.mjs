// The DEPLOYABLE page of a React renderer jar (Primer, SAP UI5, SLDS): static/index.html, for any
// CDN or static host. It is scripts/static-site-page.mjs's page (no template markers, the backend
// in one <meta name="mateu-backend"> tag) plus the renderer's mount div WITHOUT its data-base-url:
// a page that names no mount reads its backend from the meta tag and keeps its routes at the site's
// root (react-renderer shell/pageConfig.ts). The shared script is left as it is: it is a source of
// the Vaadin and Redwood bundles too.

import { staticSitePage } from '../../../../scripts/static-site-page.mjs'

/** The deployable page of the React renderer `name`, from its server template. */
export function reactSitePage(template, name) {
  const root = `<div id="mateu-${name}-root"></div>`
  const page = staticSitePage(template)
  if (!page.includes(root)) throw new Error(`site-page: the template has no ${root}`)
  return page.replace(root, `<div id="mateu-${name}"></div>\n    ${root}`)
}
