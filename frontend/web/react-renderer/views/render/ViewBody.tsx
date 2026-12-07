import React, { useEffect, useState } from 'react'
import { Button, Flash, Heading, Spinner, Stack, Text, UnderlineNav } from '@kit'
import { SkeletonText } from '@kit'
import type { MateuViewController, RenderedView } from '@rn/core/MateuViewController'
import { loadFailureMessage } from '@rn/core/uxRules'
import { ControllerProvider } from '@mr/render/ViewHost'
import { RenderBoundary } from './RenderBoundary'
import { ComponentRenderer } from './ComponentRenderer'
import { pageWidthOf } from '@mr/page/pageWidth'
import './page/page.css'
import { tx } from '@mr/i18n/texts'
import { useOwnIndicator } from '@mr/resilience/useResilience'

/** What a view shows: a skeleton while its first answer is on its way, a failure with Retry, or the tree. */
export function ViewBody({ controller, view, retry, embedded }: {
  controller: MateuViewController
  view: RenderedView
  retry: () => void
  embedded?: boolean
}) {
  // a re-load keeps the content with its own small spinner: that is the wait's indicator, so the
  // busy bar stays away (one indicator per request — resilience/waitIndicators.ts)
  useOwnIndicator(!!view.loading && !!view.component)
  if (view.loading && !view.component) return <LoadingSkeleton embedded={embedded} />
  if (view.error && !view.component) {
    const message = loadFailureMessage(view.error)
    if (embedded) return <Text as="p" className="mateu-island-error">{message.title}</Text>
    return (
      <Flash variant="danger" role="alert" style={{ margin: 'var(--base-size-16)' }}>
        <Stack gap="condensed">
          <Text weight="semibold">{message.title}</Text>
          <Text>{message.detail}</Text>
          <div><Button onClick={retry}>{tx('tryAgain')}</Button></div>
        </Stack>
      </Flash>
    )
  }
  if (!view.component) return null
  // the content area's view takes its page width (an island or an overlay is sized by its host)
  const width = embedded ? null : pageWidthOf(view.component)
  return (
    <ControllerProvider value={controller}>
      {controller.nestedApp && <NestedAppChrome controller={controller} />}
      <div
        style={{ position: 'relative', ...(width?.width === 'fixed' ? { maxWidth: columnCapOf(view.component) } : null) }}
        key={view.version}
        className={width ? 'mateu-view' : undefined}
        data-page-width={width?.width}
        data-page-type={width?.type}
      >
        {view.loading && (
          <div style={{ position: 'absolute', top: 'var(--base-size-8)', right: 'var(--base-size-8)', zIndex: 1 }}>
            <Spinner size="small" srText={tx('loading')} />
          </div>
        )}
        <RenderBoundary resetKey={view.version}>
          <ComponentRenderer component={view.component} state={view.state} data={view.data} />
        </RenderBoundary>
      </div>
    </ControllerProvider>
  )
}

/**
 * The title and tabs of a TABS App this view was opened through (a record master of routes.yaml:
 * "Customer 7" over its Orders / Notes tabs) — the web renderer's nested mateu-app. A tab opens its
 * screen in this view.
 */
function NestedAppChrome({ controller }: { controller: MateuViewController }) {
  const app = controller.nestedApp!
  const here = controller.currentRoute.replace(/^\/+|\/+$/g, '')
  return (
    <div className="mateu-nested-app" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--stack-gap-condensed)', marginBottom: 'var(--stack-gap-normal)' }}>
      {app.title ? <Heading as="h2" variant="medium" style={{ margin: 0 }}>{app.title}</Heading> : null}
      {app.subtitle ? <Text as="p" style={{ margin: 0, color: 'var(--fgColor-muted)' }}>{app.subtitle}</Text> : null}
      {app.tabs.length > 1 ? (
        <UnderlineNav aria-label={app.title || tx('mainMenu')}>
          {app.tabs.map((t) => (
            <UnderlineNav.Item
              key={t.route}
              href="#"
              aria-current={t.route.replace(/^\/+|\/+$/g, '') === here ? 'page' : undefined}
              onSelect={(e: React.MouseEvent | React.KeyboardEvent) => {
                e.preventDefault()
                void controller.navigate(t.route, t.consumedRoute, t.serverSideType)
              }}
            >
              {t.label}
            </UnderlineNav.Item>
          ))}
        </UnderlineNav>
      ) : null}
    </div>
  )
}

function LoadingSkeleton({ embedded }: { embedded?: boolean }) {
  // the skeleton is this load's indicator from the start: the busy bar never comes on top of it
  useOwnIndicator()
  // nothing for a fast answer; the shape of what is coming after 400 ms
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setShown(true), 400)
    return () => clearTimeout(t)
  }, [])
  if (!shown) return null
  return (
    <div role="progressbar" aria-label={tx('loading')} style={{ padding: embedded ? 'var(--base-size-8)' : 'var(--base-size-24)' }}>
      <SkeletonText lines={embedded ? 2 : 6} />
    </div>
  )
}

/**
 * A fixed page's measure: the column the server's envelope declares (`max-width: 1200px` on a form,
 * the 900px reading column of a component tree), else Primer's xlarge container. Full and edge pages
 * drop it — the web renderers' --mateu-page-column-cap rule.
 */
function columnCapOf(component: unknown): string {
  const style = String((component as Record<string, unknown> | null)?.['style'] ?? '')
  const m = /(?:^|;)\s*max-width\s*:\s*([0-9.]+(?:px|rem|em|ch|%))/i.exec(style)
  return m ? m[1] : '1280px'
}
