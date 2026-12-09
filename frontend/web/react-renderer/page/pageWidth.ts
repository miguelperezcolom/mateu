import { appPageWidth, pageTypeOf, resolvePageWidth, type ResolvedPageWidth } from '@infra/ui/layout/pageWidth.ts'
import type { ViewEnvelope } from './pageFrame.ts'

export { pageFrameOf, type PageFrameWidths, type ViewEnvelope } from './pageFrame.ts'

/**
 * The width a routed view takes (the first parameter of the Redwood page templates, the web
 * renderers' rule): libs/mateu's resolvePageWidth chain, as is — declared > app shell > the app's
 * default (`@App(pageWidth)`, set by the shell's extras) > full-bleed content > page type > dense
 * datagrid > fixed. Only the TOP view of the content area applies it;
 * an island or an overlay is sized by its host. A width the envelope declares (`@PageWidth` on the
 * view class) wins, as it does on the web.
 */
export function pageWidthOf(component: unknown, envelope?: ViewEnvelope): { width: ResolvedPageWidth; type: string | undefined } {
  const c = component as Parameters<typeof resolvePageWidth>[0]
  if (!c) return { width: 'fixed', type: undefined }
  const wrapped = envelope?.pageWidth
    ? ({ type: 'ServerSide', pageWidth: envelope.pageWidth, children: [c] } as unknown as typeof c)
    : c
  return { width: resolvePageWidth(wrapped, { appDefault: appPageWidth() }), type: pageTypeOf(c as never) ?? envelope?.pageType }
}
