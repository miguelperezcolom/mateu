import React, { useId, useRef, useState } from 'react'
import { AnchoredOverlay, Button, IconButton, TextInput } from '@kit'
import { TriangleDownIcon } from '@kit/icons'
import { pageFetchDepsOf } from '@rn/core/collectionPages'
import type { SwitchLevel, SwitcherEntry } from '@rn/core/levelSwitcher'
import { useLevelSwitcher } from '@rn/renderer/useLevelSwitcher'
import { useController } from '@mr/render/ViewHost'
import { tx } from '@mr/i18n/texts'
import { webCollections, webLevelRecents } from '../listing/collections'
import { useHeaderNavigate } from './HeaderExtras'
import './levelSwitcher.css'

/**
 * The switcher on a record crumb of the trail (navigation in depth §7, GitHub's `owner / repo ▾`):
 * a small ▾ button after the crumb opening a panel with the other records of that level — the
 * server's siblings, the rows of the collection the record was reached from, the recent ones under
 * "Recent" — and a box that filters them at once and, after a pause, asks that collection's own
 * search. Picking one asks about unsaved changes like a crumb click and goes to switchTarget: that
 * level's record swapped, the deeper collections kept. Nothing at all when there is nothing to offer.
 *
 * Built from kit primitives every React renderer has (AnchoredOverlay, IconButton / Button,
 * TextInput) around a plain listbox. `withLabel`: the button shows the crumb's text too (a design
 * system whose breadcrumb cannot hold it draws it apart from the crumb).
 */
export function LevelSwitcher({ trail, index, label, withLabel = false }: { trail: SwitchLevel[]; index: number; label: string; withLabel?: boolean }) {
  const controller = useController()
  const go = useHeaderNavigate()
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const anchorBox = useRef<HTMLSpanElement>(null)
  const id = `mateu-level-${useId().replace(/:/g, '')}`
  const s = useLevelSwitcher({
    trail, index, memory: webCollections, recents: webLevelRecents, deps: () => pageFetchDepsOf(controller.session), open,
  })
  if (controller.windowless || (!s.hasChoices && !open)) return null
  const name = tx('switchLevel', { label })
  const entries = s.entries
  const firstRecent = entries.findIndex((e) => e.recent)

  const close = (refocus: boolean) => {
    setOpen(false)
    setActive(-1)
    if (refocus) requestAnimationFrame(() => (anchorBox.current?.firstElementChild as HTMLElement | null)?.focus())
  }
  const pick = (entry: SwitcherEntry) => {
    const target = s.targetOf(entry)
    close(!target)
    // a record of the remembered collection needs no link here: the memory finds it among its rows
    if (target) void go(target, entry.text)
  }
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      close(true)
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (entries.length === 0) return
      const step = e.key === 'ArrowDown' ? 1 : -1
      setActive((a) => (a + step + entries.length) % entries.length)
    } else if (e.key === 'Enter' && active >= 0 && entries[active]) {
      e.preventDefault()
      pick(entries[active])
    }
  }

  return (
    <span ref={anchorBox} className="mateu-level-switcher">
      <AnchoredOverlay
        open={open}
        onOpen={() => setOpen(true)}
        onClose={() => close(false)}
        renderAnchor={(props) => withLabel
          ? <Button {...props} size="small" variant="invisible" trailingVisual={TriangleDownIcon} aria-label={name} title={name}
            aria-haspopup="listbox" aria-expanded={open}>{label}</Button>
          : <IconButton {...props} icon={TriangleDownIcon} size="small" variant="invisible" aria-label={name} title={name}
            aria-haspopup="listbox" aria-expanded={open} className="mateu-level-switcher__trigger" />}
        overlayProps={{ role: 'dialog', 'aria-label': name, width: 'medium' } as never}
        focusZoneSettings={{ disabled: true }}
      >
        <div className="mateu-level-switcher__panel">
          <TextInput
            block
            type="search"
            autoFocus
            aria-label={tx('findRecord')}
            placeholder={tx('findRecord')}
            role="combobox"
            aria-expanded={true}
            aria-controls={id}
            aria-autocomplete="list"
            aria-activedescendant={active >= 0 ? `${id}-${active}` : undefined}
            value={s.query}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => { setActive(-1); s.setQuery(e.target.value) }}
            onKeyDown={onKey}
          />
          <ul id={id} role="listbox" aria-label={name} className="mateu-level-switcher__list">
            {entries.length === 0 && <li role="presentation" className="mateu-level-switcher__empty">{tx('noRecordMatches')}</li>}
            {entries.map((entry, i) => (
              <React.Fragment key={entry.route}>
                {i === firstRecent && <li role="presentation" className="mateu-level-switcher__group">{tx('recentRecords')}</li>}
                <li id={`${id}-${i}`} role="option" aria-selected={entry.current}
                  className={'mateu-level-switcher__option' + (i === active ? ' is-active' : '') + (entry.current ? ' is-current' : '')}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(entry)}
                  // the combobox keeps the focus and drives the list (onKey); a line reached otherwise picks on Enter too
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); pick(entry) } }}>
                  <span className="mateu-level-switcher__check" aria-hidden="true">{entry.current ? '✓' : ''}</span>
                  {entry.text}
                </li>
              </React.Fragment>
            ))}
          </ul>
        </div>
      </AnchoredOverlay>
    </span>
  )
}
