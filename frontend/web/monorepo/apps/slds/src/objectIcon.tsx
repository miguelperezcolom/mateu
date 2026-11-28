import React, { createContext, useContext } from 'react'
import { WireIcon } from '@mr/views/render/catalogue/display/shared'
import { subsOf, visibleItems, type MenuItem } from '@mr/shell/menu'

// Lightning names a record page's OBJECT with its icon — a coloured tile with a white glyph, the same
// icon as the object's tab. A Mateu page carries no object; its menu entry does: the deepest entry
// whose route holds the current one (an entry without an icon takes its group's).

export interface ObjectIcon { icon: string; label: string }

export const ObjectIconContext = createContext<ObjectIcon | null>(null)
export const useObjectIcon = () => useContext(ObjectIconContext)

const norm = (r: string | undefined) => '/' + String(r ?? '').replace(/^\/+|\/+$/g, '')

/** The menu entry the current route belongs to, as its icon and label; null when none has an icon. */
export function objectIconOf(menu: MenuItem[], currentRoute: string): ObjectIcon | null {
  const here = norm(currentRoute)
  let best: { icon: string; label: string; length: number } | null = null
  const walk = (items: MenuItem[], inherited: string) => {
    for (const m of visibleItems(items)) {
      const icon = m.icon || inherited
      if (m.route) {
        const r = norm(m.route)
        const holds = r !== '/' && (here === r || here.startsWith(r + '/'))
        if (holds && icon && (!best || r.length > best.length)) best = { icon, label: m.label ?? '', length: r.length }
      }
      walk(subsOf(m), icon)
    }
  }
  walk(menu, '')
  return best ? { icon: (best as { icon: string }).icon, label: (best as { label: string }).label } : null
}

// Lightning's standard object colours, picked by the object's name so each keeps its own
const STANDARD = ['#7f8de1', '#fcb95b', '#4bc076', '#a094ed', '#f88962', '#3c97dd', '#e56798', '#7e8be4', '#22a48a', '#f2cf5b', '#8199af', '#ef6e64']
const colorOf = (s: string) => STANDARD[Math.abs([...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)) % STANDARD.length]!

/** The object's icon tile (`slds-icon_container` over a standard colour, a white glyph). */
export function ObjectIconTile({ icon, label }: ObjectIcon) {
  return (
    <span className="slds-icon_container mateu-object-icon" title={label} style={{ background: colorOf(label || icon) }}>
      <WireIcon token={icon} size={20} />
      <span className="slds-assistive-text">{label}</span>
    </span>
  )
}
