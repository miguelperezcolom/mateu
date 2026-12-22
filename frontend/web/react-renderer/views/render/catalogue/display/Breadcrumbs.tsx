import React from 'react'
import { Breadcrumbs as PrimerBreadcrumbs } from '@kit'
import { type CatalogueProps } from '../types'
import { list, str, useOpenRoute } from './shared'
import { followNavigation, linkHref, type NavigationEvent } from '@mr/shell/newTab'

// Split out of headers.tsx: a design system with its own markup for it overrides only this file.

/** Breadcrumbs: Primer's, each crumb opening its route in the app; the current item last. */
export function Breadcrumbs({ metadata }: CatalogueProps) {
  const open = useOpenRoute()
  const crumbs = list(metadata['breadcrumbs'])
  const current = str(metadata['currentItemText'])
  return (
    <PrimerBreadcrumbs>
      {crumbs.map((c, i) => {
        const link = str(c['link'])
        // the crumb's address (a route of the app under the mount, or a whole http(s) URL): a plain
        // click opens a route in the app, anything else — and a whole URL — is the browser's
        const href = linkHref(link)
        return (
          <PrimerBreadcrumbs.Item key={i} href={href ?? '#'} onClick={(e: React.MouseEvent) => {
            if (/^https?:/i.test(link)) return
            followNavigation(e as unknown as NavigationEvent, href, () => open(link, str(c['text'])))
          }}>{str(c['text'])}</PrimerBreadcrumbs.Item>
        )
      })}
      {current && <PrimerBreadcrumbs.Item selected>{current}</PrimerBreadcrumbs.Item>}
    </PrimerBreadcrumbs>
  )
}
