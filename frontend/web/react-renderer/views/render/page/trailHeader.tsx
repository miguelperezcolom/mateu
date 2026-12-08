import React, { useEffect } from 'react'
import { useController } from '@mr/render/ViewHost'
import { pageTrailCrumbs, trailOf } from '@rn/core/trailCrumbs'
import { crumbIndexOfLevel, recentOfPage, switchableLevels } from '@rn/core/levelSwitcher'
import { LevelSwitcher } from './LevelSwitcher'
import { useHeaderNavigate } from './HeaderExtras'
import { webLevelRecents } from '../listing/collections'
import type { HeaderParts } from './PageHeaderMarkup'

/**
 * The server's trail of a LISTING drawn as the page (navigation in depth §4 + §7): its crumbs, the
 * level switcher on a record crumb, and the page noted as a recent of its level — what a form page
 * gets from PageRenderer's header, for a listing whose header is its frame's (ListingFrame).
 */
export function useListingTrail(data: unknown, title: string, off: boolean): Pick<HeaderParts, 'crumbs' | 'onCrumb'> {
  const controller = useController()
  const navigate = useHeaderNavigate()
  const trail = off ? [] : (trailOf(data).length ? trailOf(data) : trailOf(controller.rendered?.data))
  const list = trail.length === 0 ? [] : pageTrailCrumbs(trail, title, controller.session.chatApp.menu)
  const switchers = new Map<number, number>()
  for (const lvl of switchableLevels(trail)) {
    const at = crumbIndexOfLevel(trail.length, list.length, lvl)
    if (at >= 0) switchers.set(at, lvl)
  }
  const recent = off || controller.windowless ? null : recentOfPage(trail, title)
  useEffect(() => {
    if (recent) webLevelRecents.note(recent.key, recent.route, recent.label)
  }, [recent?.key, recent?.route, recent?.label])
  return {
    crumbs: list.map((c, i) => {
      const switched = switchers.get(i)
      return {
        label: c.text, route: c.route ?? '', routeLabel: c.text,
        switcher: switched === undefined ? undefined
          : (withLabel: boolean) => <LevelSwitcher trail={trail} index={switched} label={c.text} withLabel={withLabel} />,
      }
    }),
    onCrumb: (route, label) => void navigate(route, label),
  }
}
