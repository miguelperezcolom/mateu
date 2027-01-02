// What a conversation is and how it behaves, pure: shared by every renderer
// (mateu-conversation.ts is the web one; React renderers and the mobile app draw their own).
import { filledMarkdown } from './markdownFill.ts'

type Json = Record<string, any>

/** A list that says something only a conversation draws: the design system's own list keeps the rest. */
export const isConversation = (metadata: Json | undefined | null): boolean =>
    !!metadata && (!!metadata['input'] || !!metadata['emptyText']
        || !!(metadata['items'] as Json[] | undefined)?.some(item => item['mine'] || item['writing'] || item['content']?.length || item['actions']?.length))

/** An input that says something only the message box has. */
export const isMessageBox = (metadata: Json | undefined | null): boolean =>
    !!metadata && !!(metadata['attachments'] || metadata['busy'] || metadata['stopActionId'] || metadata['placeholder'] || metadata['text'])

/** Whether a component's style says its height: a conversation then keeps it instead of filling the page. */
export const saysHeight = (style: string | undefined | null): boolean => /(^|;)\s*(block-size|height)\s*:/i.test(style ?? '')

/** The messages as drawn: only what is being written takes the page's values — a message somebody wrote is what it says. */
export const shownMessages = (items: Json[] | undefined | null, scopes: Record<string, unknown>): Json[] =>
    (items ?? []).map(item => item['writing'] ? { ...item, text: filledMarkdown(item['text'], scopes) ?? '' } : item)

/** How far from the end still counts as being at the end. */
export const NEAR_END = 64

export interface ScrollSpot { scrollTop: number, scrollHeight: number, clientHeight: number }
/** What was seen at the last scroll, and whether the person has gone up to read. */
export interface Following { top: number, height: number, away: boolean }

export const followingStart: Following = { top: 0, height: 0, away: false }

/**
 * Only a person going UP leaves the end. What grows below it does not, nor does a message that got shorter
 * for a moment (the scroll goes up with it) before its components were drawn. `movedByPerson`: a wheel, a
 * finger or a key just now.
 */
export const scrolledTo = (before: Following, spot: ScrollSpot, movedByPerson: boolean): Following => {
    const person = spot.scrollHeight === before.height || movedByPerson
    const gap = spot.scrollHeight - spot.scrollTop - spot.clientHeight
    const away = gap <= NEAR_END ? false : spot.scrollTop < before.top && person ? true : before.away
    return { top: spot.scrollTop, height: spot.scrollHeight, away }
}

/** Enter sends, Shift+Enter starts a line; an Enter that accepts a word of an input method is neither. */
export const sendsOnKey = (e: { key: string, shiftKey?: boolean, isComposing?: boolean }): boolean =>
    e.key === 'Enter' && !e.shiftKey && !e.isComposing
