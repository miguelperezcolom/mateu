import { highlighted } from './codeHighlight.ts'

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
