import React, { useEffect, useMemo, useRef } from 'react'
import { CODE_COLORS, CODE_COLORS_DARK, followTheme, isOnDark, tokenStyles } from '@infra/ui/codeHighlight.ts'
import { colouredCodeBlocks, copyableCodeBlocks, taskMarks, withoutRemoteImages } from '@infra/ui/markdownCode.ts'
import { sanitizeHtml } from '@mr/render/safeHtml'
import { codeLines } from '@mr/render/styleOf'

/**
 * Markdown (a Markdown component, a markdown field's value): rendered with marked, then the web
 * renderers' data-HTML policy — markdown is data, and raw HTML inside it must not run. Styled with
 * the renderer's own `.mateu-markdown` styles (Primer: index.css, the way github.com renders a README).
 */
export function Markdown({ source, noRemoteImages }: { source: string; noRemoteImages?: boolean }) {
  // marked is its own chunk, fetched the first time a screen shows markdown (the text stays readable meanwhile)
  return (
    <React.Suspense fallback={<div className="mateu-markdown" style={{ whiteSpace: 'pre-wrap' }}>{source}</div>}>
      <RenderedMarkdown source={source} noRemoteImages={noRemoteImages} />
    </React.Suspense>
  )
}

/** A fenced block with a language, coloured as <mateu-code> is. */
const CODE_CSS = `
.mateu-markdown .mateu-md-code { position: relative; }
.mateu-markdown .mateu-md-code > button { position: absolute; inset-block-start: .375rem; inset-inline-end: .5rem; opacity: 0; cursor: pointer;
  font: 500 .75rem/1.4 var(--fontStack-sansSerif, system-ui, sans-serif); color: var(--fgColor-default); padding: .25rem .625rem;
  background: var(--bgColor-default); border: var(--borderWidth-thin, 1px) solid var(--borderColor-default); border-radius: var(--borderRadius-medium, 6px); }
.mateu-markdown .mateu-md-code:is(:hover, :focus-within) > button { opacity: 1; }
@media (hover: none) { .mateu-markdown .mateu-md-code > button { opacity: 1; } }
.mateu-markdown .mateu-md-code > button:focus-visible { outline: 2px solid var(--fgColor-accent); outline-offset: 1px; }
.mateu-markdown pre.mateu-md-coloured { ${CODE_COLORS} color: var(--mateu-code-text); background: var(--mateu-code-background);
  border: 1px solid var(--mateu-code-line); border-radius: var(--borderRadius-medium, 6px); padding: .75rem 1rem; overflow-x: auto; }
.mateu-markdown pre.mateu-md-coloured[data-dark] { ${CODE_COLORS_DARK} }
.mateu-markdown pre.mateu-md-coloured > code { font: .8125rem/1.6 ui-monospace, Menlo, Consolas, monospace; color: inherit; background: none; padding: 0; }
${tokenStyles('.mateu-markdown pre.mateu-md-coloured')}`

const RenderedMarkdown = React.lazy(async () => {
  const { marked } = await import('marked')
  return {
    default: function RenderedMarkdown({ source, noRemoteImages }: { source: string; noRemoteImages?: boolean }) {
      const html = useMemo(() => {
        const clean = codeLines(sanitizeHtml(taskMarks(marked.parse(source, { async: false, gfm: true, breaks: false }) as string)))
        // a conversation's texts fetch nothing: an address in a message could carry something away
        return noRemoteImages ? withoutRemoteImages(clean) : clean
      }, [source, noRemoteImages])
      const ref = useRef<HTMLDivElement>(null)
      // the same object while the html is the same: React must not paint over the colours
      const inner = useMemo(() => ({ __html: html }), [html])
      useEffect(() => {
        let stop: (() => void) | undefined
        let gone = false
        const el = ref.current
        if (el) {
          if (!el.querySelector('.mateu-md-code')) copyableCodeBlocks(el)
          void colouredCodeBlocks(el).then((any) => {
            if (!any || gone) return
            stop = followTheme(() => el.querySelectorAll('.mateu-md-coloured').forEach((b) => b.toggleAttribute('data-dark', isOnDark(el))))
          })
        }
        return () => { gone = true; stop?.() }
      }, [inner])
      return (
        <>
          <style href="mateu-markdown-code" precedence="medium">{CODE_CSS}</style>
          <div ref={ref} className="mateu-markdown" dangerouslySetInnerHTML={inner} />
        </>
      )
    },
  }
})

/** Trusted-by-policy HTML (an html field, a rich text value): sanitized the same way. */
export function SafeHtml({ html, className }: { html: string; className?: string }) {
  const clean = useMemo(() => sanitizeHtml(html), [html])
  return <div className={className ?? 'mateu-markdown'} dangerouslySetInnerHTML={{ __html: clean }} />
}
