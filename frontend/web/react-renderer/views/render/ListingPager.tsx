import React, { useEffect, useRef, useState } from 'react'
import { nextRowsPage } from '@infra/ui/infiniteRows.ts'
import { Button, Select, Table, Text } from '@kit'
import { pagingOf } from '@rn/renderer/crudListing'
import { pageSizeOptions } from '@rn/core/listingControls'
import { type Row } from '@mr/listing/rows'
import { tx } from '@mr/i18n/texts'

// Split out of CrudRenderer.tsx: how a listing moves through its pages — a design system that grows
// its lists instead of paging them (Fiori: "More") overrides only this file.

type Paging = ReturnType<typeof pagingOf>

/**
 * The rows on screen: the page — or, with infiniteScrolling, every page loaded so far (page 0
 * starts over: a new search, sort or filter).
 */
export function useLoadedRows(infinite: boolean, paging: Paging): Row[] {
  const [acc, setAcc] = useState<{ pages: Map<number, Row[]>; key: unknown }>({ pages: new Map(), key: null })
  useEffect(() => {
    if (!infinite) return
    setAcc((a) => {
      // before the first answer the rows are a new empty list on every render: nothing to keep
      if (!paging.rows.length && ![...a.pages.values()].some((rows) => rows.length)) return a
      const pages = paging.pageNumber === 0 ? new Map<number, Row[]>() : new Map(a.pages)
      pages.set(paging.pageNumber, paging.rows as Row[])
      return { pages, key: paging.rows }
    })
  }, [infinite, paging.rows, paging.pageNumber])
  if (!infinite) return paging.rows as Row[]
  const pages = acc.key === paging.rows ? acc.pages : new Map([...acc.pages, [paging.pageNumber, paging.rows as Row[]]])
  return [...pages.keys()].sort((a, b) => a - b).flatMap((k) => pages.get(k) ?? [])
}

export interface PagerProps {
  /** What the listing declares: infiniteScrolling, its title, its layout, @Details rows. */
  m: { infinite: boolean; title: string; layout: string; detailPath?: unknown; allRowsVisible?: boolean; pageSize?: number }
  paging: Paging
  /** The rows on screen now. */
  loaded: number
  onPage: (page: number) => void
  /** The user picks another page size (wins over the listing's declared default). */
  onSize?: (size: number) => void
}

/** Under the rows: "Show more" with infiniteScrolling, else the pages (Table.Pagination). */
/** Calls `onEnd` when the element the returned ref is on comes into view, once for each `next` page. */
export function useEndReached(next: number | false | null | undefined, onEnd: () => void) {
  const [el, setEl] = useState<Element | null>(null)
  const latest = useRef(onEnd)
  latest.current = onEnd
  const asked = useRef<number | null>(null)
  useEffect(() => {
    if (typeof next !== 'number' || !el || typeof IntersectionObserver === 'undefined') return
    if (next === 1) asked.current = null // the first page again: a new search, sort or filter
    const watch = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting) || asked.current === next) return
      asked.current = next
      latest.current()
    }, { rootMargin: '0px 0px 200px 0px' })
    watch.observe(el)
    return () => watch.disconnect()
  }, [el, next])
  return setEl
}

export function ListingPager({ m, paging, loaded, onPage, onSize }: PagerProps) {
  if (m.allRowsVisible) return null
  if (m.infinite) return <ShowMore auto loaded={loaded} total={paging.totalElements} pageNumber={paging.pageNumber} onMore={() => onPage(paging.pageNumber + 1)} />
  const pages = <ListingPaging paging={paging} title={m.title} onPage={onPage} countRows={m.layout !== 'tree'} />
  const sizes = pageSizeOptions(m.pageSize, paging.pageSize)
  // the size picker: only when there is more than one page at the smallest size
  if (!onSize || m.layout === 'tree' || paging.totalElements <= sizes[0]) return pages
  return (
    <div className="mateu-listing-pager" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--stack-gap-condensed)' }}>
      {pages}
      <PageSizePicker sizes={sizes} current={paging.pageSize} onSize={onSize} />
    </div>
  )
}

/** "Rows per page": the standard sizes, the listing's declared default and the current one. */
export function PageSizePicker({ sizes, current, onSize }: { sizes: number[]; current: number; onSize: (size: number) => void }) {
  return (
    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--base-size-8)', marginInlineStart: 'auto' }}>
      <Text size="small" style={{ color: 'var(--fgColor-muted)' }}>{tx('rowsPerPage')}</Text>
      <Select value={String(current)} onChange={(e) => onSize(Number(e.target.value))}>
        {sizes.map((n) => <Select.Option key={n} value={String(n)}>{String(n)}</Select.Option>)}
      </Select>
    </label>
  )
}

/**
 * "Show more" under the rows. With `auto` (infiniteScrolling) reaching it asks for the next page by
 * itself, once per page: the button stays for the keyboard.
 */
export function ShowMore({ loaded, total, onMore, auto, pageNumber = 0 }: { loaded: number; total: number; onMore: () => void; auto?: boolean; pageNumber?: number }) {
  const end = useEndReached(nextRowsPage({ infiniteScrolling: !!auto, pageNumber, loaded, totalElements: total }), onMore)
  if (total <= 0) return null
  return (
    <div className="mateu-listing-more" ref={end}>
      {loaded < total
        ? <Button onClick={onMore}>{tx('showMore')} ({loaded} / {total})</Button>
        : <Text size="small" style={{ color: 'var(--fgColor-muted)' }}>{total} {total === 1 ? 'item' : 'items'}</Text>}
    </div>
  )
}

function ListingPaging({ paging, title, onPage, countRows }: { paging: Paging; title: string; onPage: (i: number) => void; countRows: boolean }) {
  if (paging.totalElements > paging.pageSize && paging.pageSize > 0) {
    return (
      <Table.Pagination
        key={`${paging.pageNumber}-${paging.totalElements}`}
        aria-label={tx('pagesOf', { name: title || tx('theList') })}
        pageSize={paging.pageSize}
        totalCount={paging.totalElements}
        defaultPageIndex={paging.pageNumber}
        onChange={({ pageIndex }: { pageIndex: number }) => onPage(pageIndex)}
      />
    )
  }
  // a tree's total counts its top-level rows only: no count under it (it would read wrong)
  if (paging.totalElements <= 0 || !countRows) return null
  return <Text as="p" size="small" className="mateu-listing-count" style={{ gridArea: 'footer', color: 'var(--fgColor-muted)' }}>{paging.totalElements} {paging.totalElements === 1 ? 'item' : 'items'}</Text>
}
