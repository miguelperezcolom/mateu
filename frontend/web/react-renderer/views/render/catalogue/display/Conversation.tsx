import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { IconButton } from '@kit'
import { PaperAirplaneIcon, PlusIcon, SquareFillIcon, XIcon } from '@kit/icons'
import { chromeText } from '@infra/ui/chromeTexts.ts'
import { followingStart, saysHeight, scrolledTo, sendsOnKey, shownMessages, type Following } from '@infra/ui/conversationModel.ts'
import { uploadedId } from '@rn/core/uploadEndpoint.ts'
import { Markdown } from '@mr/render/Markdown'
import { useController } from '@mr/render/ViewHost'
import { styleOf } from '@mr/render/styleOf'
import { ComponentRenderer } from '../../ComponentRenderer'
import { CatalogueProps, Dict } from '../types'
import { list, MateuAvatar, str } from './shared'
import './conversation.css'

/** What is kept under the conversation, when it fills the page. */
const BELOW = 16

/**
 * What a conversation keeps while the view is drawn anew (every answer, each step of a stream, mounts it
 * again): where the person is reading, what they are writing and the files they attached.
 */
interface Kept { seen: Following; draft: string; written: string; files: Attached[]; error: string; nextKey: number; draw?: () => void }
const keptByView = new WeakMap<object, Map<string, Kept>>()
function useKept(key: string): Kept {
  const controller = useController()
  let all = keptByView.get(controller)
  if (!all) keptByView.set(controller, all = new Map())
  let kept = all.get(key)
  if (!kept) all.set(key, kept = { seen: followingStart, draft: '', written: '', files: [], error: '', nextKey: 0 })
  const [, setDrawn] = useState(0)
  useLayoutEffect(() => {
    const draw = () => setDrawn((n) => n + 1)
    kept.draw = draw
    return () => { if (kept.draw === draw) kept.draw = undefined }
  }, [kept])
  return kept
}

/**
 * A conversation (MessageList with an input, or anything only a conversation has): each side, what a message
 * holds and what can be done with it. With an input it takes the height left on the page and stays at its
 * last message, unless the person went up to read (conversationModel.ts, the web renderer's own rules).
 */
export function Conversation({ component, metadata: m, state, data }: CatalogueProps) {
  const controller = useController()
  const input = m['input'] as Dict | undefined
  const items = shownMessages(list(m['items']), { state, data, appState: controller.session.appState }) as Dict[]
  const host = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const kept = useKept(str(component['id']) || 'conversation')
  const movedAt = useRef(0)
  const [away, setAway] = useState(kept.seen.away)
  const style = styleOf(component)
  const sized = saysHeight(str(component['style']))

  const toEnd = useCallback(() => {
    const el = scroller.current
    if (!el) return
    el.scrollTop = el.scrollHeight
    kept.seen = { top: el.scrollTop, height: el.scrollHeight, away: false }
    setAway(false)
  }, [kept])
  // drawn anew: whoever had gone up goes on reading where they were, the rest stays at the end
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    if (kept.seen.away) el.scrollTop = kept.seen.top
    else el.scrollTop = el.scrollHeight
  }, [kept])

  // with an input it ends where the window does; one whose style says a height keeps it
  useLayoutEffect(() => {
    const el = host.current
    if (!el || !input || sized) return
    const fit = () => {
      const top = el.getBoundingClientRect().top + window.scrollY
      const height = `${Math.max(320, window.innerHeight - top - BELOW)}px`
      if (el.style.height !== height) el.style.height = height
    }
    fit()
    window.addEventListener('resize', fit)
    const sizes = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(fit)
    sizes?.observe(el)
    return () => { window.removeEventListener('resize', fit); sizes?.disconnect() }
  }, [!!input, sized])

  // what grows (a text being written, a component drawn late) keeps the end in view
  useEffect(() => {
    const el = scroller.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const follow = () => {
      if (!kept.seen.away) toEnd()
      // what is above was drawn late (a lazy Markdown): the reader stays on the same line
      else if (el.scrollTop < kept.seen.top) el.scrollTop = kept.seen.top
    }
    const sizes = new ResizeObserver(follow)
    sizes.observe(el)
    if (el.firstElementChild) sizes.observe(el.firstElementChild)
    follow()
    return () => sizes.disconnect()
  }, [toEnd, kept])
  useEffect(() => { if (!kept.seen.away) toEnd() })

  const moved = () => { movedAt.current = Date.now() }
  const emptyText = str(m['emptyText'])
  return (
    <div ref={host} className="mateu-conversation" style={style}>
      <div ref={scroller} className="mateu-conversation__messages" tabIndex={input ? 0 : undefined}
        onWheel={moved} onTouchMove={moved} onKeyDown={moved}
        onScroll={(e) => {
          kept.seen = scrolledTo(kept.seen, e.currentTarget, Date.now() - movedAt.current < 300)
          setAway(kept.seen.away)
        }}>
        <ul>
          {items.map((item, i) => {
            const mine = item['mine'] === true
            const writing = item['writing'] === true
            const content = list(item['content'])
            const actions = list(item['actions'])
            return (
              <li key={str(item['id']) || i} className={mine ? 'mine' : undefined} aria-busy={writing || undefined}>
                {!mine && <span className="mateu-conversation__avatar" aria-hidden="true">
                  <MateuAvatar name={str(item['userName'])} image={item['userImg']} abbreviation={item['userAbbr']} size={32}
                    colorIndex={item['userColorIndex'] == null ? undefined : Number(item['userColorIndex'])} />
                </span>}
                <div className="mateu-conversation__body">
                  {item['userName'] || item['time'] ? (
                    <div className={'mateu-conversation__who' + (mine && !item['time'] ? ' mateu-conversation__sr' : '')}>
                      {item['userName'] ? <b>{str(item['userName'])}</b> : null}{item['time'] ? <time>{str(item['time'])}</time> : null}
                    </div>
                  ) : null}
                  {item['text'] ? <div className="mateu-conversation__text"><Markdown source={str(item['text'])} noRemoteImages /></div> : null}
                  {writing && <span className="mateu-conversation__writing" role="status" aria-label={chromeText('messageWriting')}><i /><i /><i /></span>}
                  {content.length > 0 && <div className="mateu-conversation__content">
                    {content.map((c, ci) => <div key={ci}><ComponentRenderer component={c} state={state} data={data} /></div>)}
                  </div>}
                  {actions.length > 0 && <div className="mateu-conversation__actions">
                    {actions.map((c, ci) => <ComponentRenderer key={ci} component={c} state={state} data={data} />)}
                  </div>}
                </div>
              </li>
            )
          })}
          {items.length === 0 && emptyText && <li className="mateu-conversation__empty">{emptyText}</li>}
        </ul>
      </div>
      {input && (
        <div className="mateu-conversation__foot">
          {away && <button type="button" className="mateu-conversation__end" onClick={toEnd}>{chromeText('latestMessages')}</button>}
          <MessageBox metadata={input} onSent={toEnd} keptAs={str(component['id']) || 'conversation'} />
        </div>
      )}
    </div>
  )
}

interface Attached { name: string; id?: string; key: number }

/**
 * Where a message is written: it grows with the text, Enter sends and Shift+Enter starts a line. Files are
 * picked, dropped or pasted (`attachments`), go to `/upload` and travel with the message. While `busy` its
 * button stops the answer instead. What is being written is its own: an answer that redraws the page does
 * not take it away.
 */
export function MessageBox({ metadata: m, onSent, keptAs }: { metadata: Dict; onSent?: () => void; keptAs?: string }) {
  const controller = useController()
  const kept = useKept(`${keptAs ?? str(m['actionId'])}/box`)
  const actionId = str(m['actionId'])
  const stopActionId = str(m['stopActionId'])
  const attachments = m['attachments'] === true
  const busy = m['busy'] === true
  const written = str(m['text'])
  const { draft: text, files, error } = kept
  const setText = (value: string) => { kept.draft = value; kept.draw?.() }
  const setFiles = (change: (files: Attached[]) => Attached[]) => { kept.files = change(kept.files); kept.draw?.() }
  const setError = (value: string) => { kept.error = value; kept.draw?.() }
  const [dropping, setDropping] = useState(false)
  const area = useRef<HTMLTextAreaElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const uploading = files.some((f) => f.id === undefined)
  const sendable = !busy && !uploading && (text.trim() !== '' || files.length > 0)
  const name = str(m['placeholder']) || chromeText('boxMessage')

  // what the page puts in the box (a question to ask again): each new text it says replaces what was written
  useEffect(() => {
    if (written === kept.written) return
    kept.written = written
    if (written) { setText(written); area.current?.focus() }
  })
  useLayoutEffect(() => {
    const el = area.current
    if (!el) return
    // measured once it is laid out: a design system's host may draw its slot later (it measures 0)
    const fit = () => {
      el.style.height = 'auto'
      if (el.scrollHeight > 0) el.style.height = `${el.scrollHeight}px`
    }
    fit()
    if (typeof ResizeObserver === 'undefined' || !el.parentElement) return
    let width = el.parentElement.clientWidth
    const sizes = new ResizeObserver(() => {
      const now = el.parentElement?.clientWidth ?? width
      if (now !== width) { width = now; fit() }
    })
    sizes.observe(el.parentElement)
    return () => sizes.disconnect()
  }, [text])

  // its actions run without the page's waiting veil: an answer is read, and stopped, while it is written
  const run = (id: string, parameters: Dict) => void controller.runAction(id, parameters, false, true)
  const send = () => {
    if (!actionId || !sendable) return
    run(actionId, { message: text, ...(attachments ? { files: files.map(({ id, name: n }) => ({ id, name: n })) } : {}) })
    setText('')
    setFiles(() => [])
    onSent?.()
  }
  const attach = async (picked: File[]) => {
    setError('')
    for (const file of picked) {
      const key = kept.nextKey++
      setFiles((f) => [...f, { name: file.name, key }])
      const id = await uploadedId(controller.session.api, { name: file.name, body: file })
      if (id === undefined) setError(`${file.name}: ${chromeText('uploadFailed')}`)
      setFiles((f) => f.flatMap((each) => each.key !== key ? [each] : id === undefined ? [] : [{ ...each, id }]))
    }
  }

  return (
    <div className="mateu-message-box" data-dropping={dropping || undefined}
      onDragOver={(e) => { if (attachments && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDropping(true) } }}
      onDragLeave={() => setDropping(false)}
      onDrop={(e) => { if (attachments && e.dataTransfer.files.length) { e.preventDefault(); setDropping(false); void attach(Array.from(e.dataTransfer.files)) } }}>
      {files.length > 0 && <ul>{files.map((file) => (
        <li key={file.key} data-waiting={file.id === undefined || undefined}><span>{file.name}</span>
          <IconButton size="small" variant="invisible" icon={XIcon} aria-label={`${chromeText('remove')} ${file.name}`}
            onClick={() => setFiles((f) => f.filter((each) => each.key !== file.key))} /></li>
      ))}</ul>}
      {error && <div role="alert" className="mateu-message-box__error">{error}</div>}
      <div className="mateu-message-box__line">
        {attachments && <>
          <IconButton variant="invisible" icon={PlusIcon} aria-label={chromeText('attachFiles')} onClick={() => picker.current?.click()} />
          <input ref={picker} type="file" multiple hidden onChange={(e) => { const picked = Array.from(e.target.files ?? []); e.target.value = ''; void attach(picked) }} />
        </>}
        <textarea ref={area} rows={1} aria-label={name} placeholder={name} value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (sendsOnKey({ key: e.key, shiftKey: e.shiftKey, isComposing: e.nativeEvent.isComposing })) { e.preventDefault(); send() } }}
          onPaste={(e) => {
            const pasted = Array.from(e.clipboardData.files)
            if (attachments && pasted.length) { e.preventDefault(); void attach(pasted) }
          }} />
        {busy && stopActionId
          ? <IconButton variant="primary" icon={SquareFillIcon} aria-label={chromeText('boxStop')} onClick={() => run(stopActionId, {})} />
          : <IconButton variant="primary" icon={PaperAirplaneIcon} aria-label={chromeText('send')} disabled={!sendable} onClick={send} />}
      </div>
    </div>
  )
}
