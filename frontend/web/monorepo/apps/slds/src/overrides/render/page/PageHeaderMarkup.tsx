import { PageHeaderMarkup as SharedPageHeaderMarkup, type HeaderParts } from '@mr/views/render/page/PageHeaderMarkup'
import { ObjectIconTile, useObjectIcon } from '../../../objectIcon'

/**
 * SLDS's page header: the shared one, and — on the view's own page with a title and no avatar or icon
 * of its own — the OBJECT's icon tile before the title, as a Lightning record page has.
 */
export function PageHeaderMarkup(p: HeaderParts) {
  const object = useObjectIcon()
  const visual = p.visual ?? (p.level === 0 && !p.nested && p.title && object ? <ObjectIconTile {...object} /> : null)
  return <SharedPageHeaderMarkup {...p} visual={visual} />
}

export type { HeaderParts }
