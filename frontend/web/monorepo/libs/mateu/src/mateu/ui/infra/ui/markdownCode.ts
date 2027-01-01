import { highlighted } from './codeHighlight.ts'
import { announce } from '../a11y/announcer.ts'
import { chromeText } from './chromeTexts.ts'

/** A task list's boxes (`- [x] done`) as what they say: an input is not content, and the policy drops it. */
export const taskMarks = (html: string): string =>
    html.replace(/<input\b[^>]*\btype="checkbox"[^>]*>/g, (input) => /\bchecked\b/.test(input) ? '☑' : '☐')

/** A fenced block that says its language gets its colours, once the highlighter is there. */
export const colouredCodeBlocks = async (root: ParentNode): Promise<boolean> => {
    const done = await Promise.all(Array.from(root.querySelectorAll<HTMLElement>('pre > code[class*="language-"]')).map(async (code) => {
        const language = /language-(\S+)/.exec(code.className)?.[1]
        const html = await highlighted(code.textContent ?? '', language)
        if (html === undefined) return false
        code.innerHTML = html // the library's own escaping: the text and its spans
        code.parentElement!.classList.add('mateu-md-coloured')
        return true
    }))
    return done.includes(true)
}

/** A Copy button on every block, which copies what the block says. */
export const copyableCodeBlocks = (root: ParentNode): void => {
    root.querySelectorAll('pre').forEach((pre) => {
        const box = document.createElement('div')
        box.className = 'mateu-md-code'
        const button = document.createElement('button')
        button.type = 'button'
        button.textContent = chromeText('copy')
        button.addEventListener('click', async () => {
            const done = await navigator.clipboard?.writeText((pre.textContent ?? '').replace(/\n$/, '')).then(() => true, () => false)
            if (!done) return
            button.textContent = chromeText('copied')
            announce(chromeText('agentCodeCopied'))
            setTimeout(() => { button.textContent = chromeText('copy') }, 2000)
        })
        pre.replaceWith(box)
        box.append(pre, button)
    })
}

/**
 * The HTML with every image that would be FETCHED (not a `data:` one) turned into its alt text (S13):
 * in an assistant's answer, text the model was steered into writing could name an image URL that
 * carries state values in its query — a request leaving the tab with no click. Redwood's chat does
 * the same. Inline `data:` images (a diagram the agent drew) fetch nothing and stay.
 */
export const withoutRemoteImages = (html: string): string => {
    if (typeof document === 'undefined') return html
    const template = document.createElement('template')
    template.innerHTML = html
    // not only <img> (GA review 2, N-6): media elements, <picture> sources, an SVG <image>/<use>/
    // <feImage>, the `background`/`poster`/`srcset` attributes and a `url(…)` in an inline style all
    // fetch with no click. The media go; a <picture> keeps its <img> (judged like any other).
    for (const el of Array.from(template.content.querySelectorAll('*'))) {
        const tag = el.localName.toLowerCase()
        if (REMOTE_MEDIA_TAGS.has(tag)) { el.remove(); continue }
        if (tag === 'picture') { el.replaceWith(...Array.from(el.childNodes)); continue }
        if (SVG_FETCHING_TAGS.has(tag) && el.namespaceURI === SVG_NS) {
            const href = (el.getAttribute('href') ?? el.getAttribute('xlink:href') ?? '').trim()
            if (!/^(data:|#)/i.test(href) || !href) { el.remove(); continue }
        }
        for (const attr of Array.from(el.attributes)) {
            const name = attr.name.toLowerCase()
            if (FETCHING_ATTRIBUTES.has(name)) el.removeAttribute(attr.name)
            else if (name === 'style' && /url\s*\(|image-set|@import|\\/i.test(attr.value)) el.removeAttribute(attr.name)
        }
    }
    template.content.querySelectorAll('img').forEach((img) => {
        const src = (img.getAttribute('src') ?? '').trim()
        if (/^data:/i.test(src)) return
        img.replaceWith(document.createTextNode(img.getAttribute('alt') ?? ''))
    })
    return template.innerHTML
}

const SVG_NS = 'http://www.w3.org/2000/svg'
/** Elements that fetch what they name and that a chat answer never needs. */
const REMOTE_MEDIA_TAGS = new Set(['video', 'audio', 'source', 'track', 'embed', 'object', 'iframe', 'frame', 'link', 'meta', 'base'])
/** SVG elements that fetch their `href` (a `data:` one or a local `#id` fetches nothing). */
const SVG_FETCHING_TAGS = new Set(['image', 'use', 'feimage', 'script'])
/** Attributes that make an element fetch (`srcset` included: it is dropped, so an img's own `src` decides). */
const FETCHING_ATTRIBUTES = new Set(['background', 'poster', 'srcset', 'lowsrc', 'dynsrc', 'longdesc', 'ping'])
