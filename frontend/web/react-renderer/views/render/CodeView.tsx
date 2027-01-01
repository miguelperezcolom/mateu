import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@kit'
import { CODE_COLORS, CODE_COLORS_DARK, followTheme, highlighted, isOnDark, languageOfFile, tokenStyles } from '@infra/ui/codeHighlight.ts'
import { diffRows, foldRows, htmlLinesOf, linesOf, type DiffRow } from '@infra/ui/codeText.ts'
import { tx } from '@mr/i18n/texts'
import { useRun } from '@mr/render/wire'
import { AccessibilityInfo } from '@mr/shims/react-native'

type Dict = Record<string, unknown>

/** The web renderer's <mateu-code>, drawn with the same pure lines, differences and colours. */
const CSS = `
.mateu-code { min-width: 0; max-width: 100%; color: var(--mateu-code-text); ${CODE_COLORS} }
.mateu-code[data-dark] { ${CODE_COLORS_DARK} }
.mateu-code figure { position: relative; display: flex; flex-direction: column; margin: 0; max-height: 100%; box-sizing: border-box;
  border: 1px solid var(--mateu-code-line); border-radius: var(--borderRadius-medium, 6px); background: var(--mateu-code-background); overflow: hidden; }
.mateu-code figcaption { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: .375rem .5rem .375rem 1rem;
  border-bottom: 1px solid var(--mateu-code-line); font: .8125rem/1.4 ui-monospace, Menlo, Consolas, monospace; }
.mateu-code figcaption > span:first-child { overflow-wrap: anywhere; min-width: 0; }
.mateu-code__copy { flex: none; }
.mateu-code__copy--over { position: absolute; z-index: 1; inset-block-start: .375rem; inset-inline-end: .5rem; opacity: 0; }
.mateu-code figure:hover .mateu-code__copy--over, .mateu-code figure:focus-within .mateu-code__copy--over { opacity: 1; }
@media (hover: none) { .mateu-code .mateu-code__copy--over { opacity: 1; } }
.mateu-code pre { margin: 0; padding-block: .75rem; overflow: auto; min-height: 0; tab-size: 4; direction: ltr; text-align: left;
  font: .8125rem/1.6 ui-monospace, Menlo, Consolas, monospace; background: none; color: inherit; }
.mateu-code pre:focus-visible, .mateu-code button.n:focus-visible, .mateu-code .fold:focus-visible { outline: 2px solid var(--mateu-code-number); outline-offset: -2px; }
.mateu-code code { display: block; width: max-content; min-width: 100%; font: inherit; background: none; padding: 0; color: inherit; }
.mateu-code .l { display: flex; }
.mateu-code .l.added { background: var(--mateu-code-added); }
.mateu-code .l.removed { background: var(--mateu-code-removed); }
.mateu-code .n { flex: none; box-sizing: border-box; min-width: 3.25rem; padding: 0 .75rem 0 .5rem; text-align: right; font: inherit;
  color: var(--mateu-code-muted); background: none; border: 0; user-select: none; }
.mateu-code .n::before { content: attr(data-n); }
.mateu-code button.n { cursor: pointer; }
.mateu-code button.n:hover { color: var(--mateu-code-number); text-decoration: underline; }
.mateu-code .s { flex: none; width: 1.25rem; text-align: center; white-space: pre; color: var(--mateu-code-muted); user-select: none; }
.mateu-code .t { flex: 1; padding-inline: 1rem; white-space: pre; }
.mateu-code :is(.n, .s) + .t { padding-inline-start: .25rem; }
.mateu-code--wrap code { width: auto; }
.mateu-code--wrap .t { white-space: pre-wrap; overflow-wrap: anywhere; min-width: 0; }
.mateu-code .fold { display: block; width: 100%; padding: .25rem 1rem; text-align: left; border: 0; cursor: pointer; font: inherit;
  border-block: 1px solid var(--mateu-code-line); background: none; color: var(--mateu-code-number); }
.mateu-code .fold:first-child { margin-block-start: -.75rem; border-block-start: 0; }
.mateu-code .fold:last-child { margin-block-end: -.75rem; border-block-end: 0; }
${tokenStyles('.mateu-code .t')}`

/** The lines coloured, once the highlighter is there; undefined: shown as plain text. */
function useColoured(text: string | undefined, language: string | undefined): string[] | undefined {
  const [done, setDone] = useState<{ text: string; lines: string[] } | undefined>()
  useEffect(() => {
    let gone = false
    if (text != null) {
      void highlighted(text, language).then((html) => {
        if (!gone && html !== undefined) setDone({ text, lines: htmlLinesOf(html.replace(/\r\n?/g, '\n')) })
      })
    }
    return () => { gone = true }
  }, [text, language])
  return done && done.text === text ? done.lines : undefined
}

/**
 * A piece of code: monospaced, its spaces as written, in colour, with Copy and, when asked, line
 * numbers. With `before` it shows what changed. With a `lineActionId` each line's number is a button
 * that runs the action with `_line` (and `_side` in a diff). The text is never a template nor HTML.
 */
export function CodeView({ metadata: m, style }: { metadata: Dict; style?: React.CSSProperties }) {
  const code = String(m['code'] ?? '')
  const before = m['before'] == null ? undefined : String(m['before'])
  const fileName = m['fileName'] ? String(m['fileName']) : ''
  const language = (m['language'] ? String(m['language']) : '') || languageOfFile(fileName)
  const lineActionId = m['lineActionId'] ? String(m['lineActionId']) : ''
  const numbered = m['lineNumbers'] === true || !!lineActionId
  const firstLine = Number(m['firstLine'] ?? 1) || 1
  const run = useRun()
  const now = useMemo(() => linesOf(code), [code])
  const old = useMemo(() => (before === undefined ? [] : linesOf(before)), [before])
  const painted = useColoured(code, language)
  const paintedOld = useColoured(before, language)
  const groups = useMemo(() => (before === undefined ? [] : foldRows(diffRows(old, now))), [before, old, now])
  const [unfolded, setUnfolded] = useState<{ of: string; at: number[] }>({ of: '', at: [] })
  const textsKey = `${code}\u0000${before ?? ''}`
  const open = unfolded.of === textsKey ? unfolded.at : []
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => followTheme(() => {
    const el = root.current
    if (el?.parentElement) el.toggleAttribute('data-dark', isOnDark(el.parentElement))
  }), [])

  const copy = async () => {
    const done = await navigator.clipboard?.writeText(code).then(() => true, () => false)
    if (!done) return
    setCopied(true)
    AccessibilityInfo.announceForAccessibility(tx('agentCodeCopied'))
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setCopied(false), 2000)
  }
  const number = (index: number | undefined, side?: 'before' | 'after') => {
    if (!numbered) return null
    if (index === undefined) return <span className="n" />
    const line = index + firstLine
    // drawn by the style sheet: selecting the code does not take the numbers along
    return lineActionId
      ? <button className="n" type="button" data-n={line} aria-label={tx('codeLine', { line })}
          onClick={() => run(lineActionId, { _line: line, ...(side ? { _side: side } : {}) })} />
      : <span className="n" data-n={line} aria-hidden="true" />
  }
  const textOf = (lines: string[], coloured: string[] | undefined, index: number) =>
    coloured?.length === lines.length
      // highlight.js's own escaping: the text and its spans
      ? <span className="t" dangerouslySetInnerHTML={{ __html: coloured[index] + '\n' }} />
      : <span className="t">{lines[index] + '\n'}</span>
  const row = (r: DiffRow) => (
    <div className={`l ${r.kind}`} key={`${r.before ?? ''}:${r.after ?? ''}`}>
      {number(r.before, 'before')}{number(r.after, 'after')}
      <span className="s">{r.kind === 'added' ? '+' : r.kind === 'removed' ? '−' : ' '}</span>
      {r.kind === 'removed' ? textOf(old, paintedOld, r.before!) : textOf(now, painted, r.after!)}
    </div>
  )
  const copyButton = (over: boolean) => (
    <span className={over ? 'mateu-code__copy mateu-code__copy--over' : 'mateu-code__copy'}>
      <Button size="small" onClick={() => void copy()}>{copied ? tx('copied') : tx('copy')}</Button>
    </span>
  )
  return (
    <div ref={root} className={m['wrapLines'] === true ? 'mateu-code mateu-code--wrap' : 'mateu-code'} style={style}>
      <style href="mateu-code" precedence="medium">{CSS}</style>
      <figure>
        {fileName ? <figcaption><span>{fileName}</span>{copyButton(false)}</figcaption> : copyButton(true)}
        <pre tabIndex={0} role="region" aria-label={fileName || tx('codeBlock')}><code>
          {before !== undefined
            ? groups.map((group, at) => group.folded && !open.includes(at)
              ? <button className="fold" type="button" key={`f${at}`} onClick={() => setUnfolded({ of: textsKey, at: [...open, at] })}>
                  {tx('codeUnchanged', { count: group.rows.length })}
                </button>
              : <React.Fragment key={`g${at}`}>{group.rows.map(row)}</React.Fragment>)
            : now.map((_, index) => <div className="l" key={index}>{number(index)}{textOf(now, painted, index)}</div>)}
        </code></pre>
      </figure>
    </div>
  )
}
