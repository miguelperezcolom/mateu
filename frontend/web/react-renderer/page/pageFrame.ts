/** A width a routed view resolves to (libs/mateu ResolvedPageWidth). */
export type PageWidthName = 'fixed' | 'full' | 'edge'

/** What the controller says of the answer's envelope (RenderedView.envelope). */
export interface ViewEnvelope { pageType?: string; pageWidth?: string; viaMediator: boolean }

const ORDER: Record<PageWidthName, number> = { fixed: 0, full: 1, edge: 2 }
const widerOf = (a: PageWidthName, b: PageWidthName): PageWidthName => (ORDER[a] >= ORDER[b] ? a : b)
const isRecordPageType = (t: string | undefined) => t === 'detail' || t === 'form'

/** A page's frame: how wide the view (its header) is, and the column its body keeps inside it. */
export interface PageFrameWidths { header: PageWidthName; headerCap: string; body: PageWidthName; bodyCap: string | null }

/**
 * The frame of a page given the listing it was opened from (3.0.22, the web's recordPageFrame): a
 * record's view, editor or creation form opened from a listing gets a header as wide as the
 * listing's — or as its body, when that is wider — and its body keeps its own width (left-aligned
 * under the title). Anything else: header and body alike.
 */
export function pageFrameOf(
  page: { width: PageWidthName; cap: string },
  envelope: ViewEnvelope | undefined,
  listing: { width: PageWidthName; cap: string } | undefined,
): PageFrameWidths {
  const record = !!envelope?.viaMediator && isRecordPageType(envelope.pageType)
  if (!record) return { header: page.width, headerCap: page.cap, body: page.width, bodyCap: null }
  const around = listing ?? { width: 'fixed' as PageWidthName, cap: '1280px' }
  const header = widerOf(around.width, page.width)
  // both fixed: the wider of the two columns (the listing's container over a 900px reading column)
  const headerCap = header === 'fixed' ? widerCap(around.cap, page.cap) : 'none'
  const bodyCap = page.width === 'fixed' && (header !== 'fixed' || headerCap !== page.cap) ? page.cap : null
  return { header, headerCap, body: page.width, bodyCap }
}

const px = (cap: string): number => {
  const m = /^([0-9.]+)(px|rem|em)$/.exec(cap.trim())
  if (!m) return Number.POSITIVE_INFINITY
  return m[2] === 'px' ? parseFloat(m[1]) : parseFloat(m[1]) * 16
}

const widerCap = (a: string, b: string): string => (px(a) >= px(b) ? a : b)
