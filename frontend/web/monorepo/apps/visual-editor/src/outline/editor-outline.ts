import { LitElement, html, css, nothing, type TemplateResult } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import { PageDoc, PageNode, NodePath, idToPath, pathToId, presentSlots, slotSeg } from '../model/pageModel'
import { expandedFor } from '../canvas/canvasSelection'
import { layersDrop, type LayersDrop } from './layersDrop'

const DRAG_THRESHOLD = 4 // px before a press becomes a drag (vs a click-to-select), as on the canvas

/**
 * The Layers / Outline panel — the navigator every serious visual editor has (Figma, Webflow,
 * GrapesJS): the page's component tree as a collapsible list, so a node deep in the tree can be
 * selected, reordered and deleted without hunting for it on the canvas. Selection is shared with the
 * canvas through the same `node-selected` event the shell already routes; delete/reorder ride the
 * existing `node-delete` / `node-move` events (each is preceded by a selection so the shell's
 * selectedPath-based handlers act on the right node — property writes are synchronous, so both
 * events land in the same tick with the selection already updated). A row can also be DRAGGED to
 * another place or into another container ({@link layersDrop}): it ends as the canvas's own
 * `node-moved`, so the rules and the undo are the same. Pointer events, as there (see editor-canvas).
 */
@customElement('editor-outline')
export class EditorOutline extends LitElement {
    static styles = css`
        :host { display: flex; flex-direction: column; min-height: 0; height: 100%; font: 13px var(--ve-font, system-ui); }
        .head { padding: 0.5rem 0.6rem; font-weight: 600; color: var(--ve-secondary, #6b7280); text-transform: uppercase;
                letter-spacing: .04em; font-size: 11px; border-bottom: 1px solid var(--ve-border, #eef0f2); }
        .tree { flex: 1; overflow: auto; padding: 0.25rem 0; position: relative; }
        .row.dragged { opacity: .45; }
        .row.drop-inside { outline: 2px solid var(--ve-primary, #4f8cff); outline-offset: -2px; }
        .drop-line { position: absolute; right: 0.4rem; height: 2px; background: var(--ve-primary, #4f8cff); border-radius: 2px; pointer-events: none; }
        .row { display: flex; align-items: center; gap: 0.25rem; padding: 0.15rem 0.4rem; cursor: pointer;
               border-radius: 5px; user-select: none; }
        .row:hover { background: var(--ve-hover, #f4f6f8); }
        .row.sel { background: var(--ve-primary-10, #e7efff); }
        .row.sel .type { color: var(--ve-primary-text, #1d4ed8); font-weight: 600; }
        .caret { width: 14px; text-align: center; color: var(--ve-tertiary, #9aa2ad); flex: 0 0 auto; font-size: 10px; }
        .caret.leaf { visibility: hidden; }
        .label { flex: 1; min-width: 0; display: flex; align-items: baseline; gap: 0.4rem; overflow: hidden; }
        .type { white-space: nowrap; }
        .noted { color: var(--ve-warning); font-size: 11px; flex: none; }
        .hint { color: var(--ve-tertiary, #9aa2ad); font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .actions { display: none; gap: 0.1rem; flex: 0 0 auto; }
        .row:hover .actions, .row.sel .actions { display: flex; }
        .actions button { border: none; background: transparent; cursor: pointer; color: var(--ve-tertiary, #9aa2ad); padding: 0 2px;
                          font-size: 12px; line-height: 1; border-radius: 4px; }
        .actions button:hover { background: var(--ve-hover, #dde3ea); color: var(--ve-text, #374151); }
        .empty { padding: 0.75rem 0.6rem; color: var(--ve-tertiary, #9aa2ad); }
        .slot { display: flex; align-items: center; gap: 0.25rem; padding: 0.1rem 0.4rem; color: var(--ve-tertiary, #9aa2ad);
                font-size: 10px; text-transform: uppercase; letter-spacing: .05em; user-select: none; cursor: pointer; }
        .slot .count { text-transform: none; letter-spacing: 0; }
    `

    @property({ attribute: false }) doc?: PageDoc
    @property({ attribute: false }) selectedPath: NodePath | null = null

    @state() private collapsed = new Set<string>()

    @state() private drag: { from: NodePath; startX: number; startY: number; active: boolean } | null = null
    /** Where the dragged row would land now, and the line that shows it (the tree's own coordinates). */
    @state() private drop: (LayersDrop & { over: string; line?: { top: number; left: number } }) | null = null
    /** The click that ends a drag is not a selection. */
    private suppressClick = false

    disconnectedCallback() {
        super.disconnectedCallback()
        this.endDrag()
    }

    /**
     * A node selected anywhere else (a click on the canvas, undo, a new node) opens its ancestors here,
     * so its row is never hidden inside a collapsed group, and scrolls into view.
     */
    willUpdate(changed: Map<string, unknown>) {
        if (changed.has('selectedPath') && this.selectedPath) {
            const next = expandedFor(this.collapsed, this.selectedPath)
            if (next.size !== this.collapsed.size) this.collapsed = next
        }
    }

    updated(changed: Map<string, unknown>) {
        if (changed.has('selectedPath') && this.selectedPath) {
            const row = this.renderRoot.querySelector('.row.sel') as HTMLElement | null
            row?.scrollIntoView?.({ block: 'nearest' })
            // the arrows walk the tree: the keyboard stays on the row they are on
            if (row && this.renderRoot instanceof ShadowRoot && this.renderRoot.activeElement?.classList.contains('row')) row.focus()
        }
    }

    render() {
        const root = this.doc?.layout
        return html`
            <div class="head">Layers</div>
            <div class="tree" role="tree" aria-label="Layers">
                ${root ? this.renderNode(root, []) : html`<div class="empty">No page loaded.</div>`}
                ${this.drop?.line ? html`<div class="drop-line" style="top:${this.drop.line.top}px; left:${this.drop.line.left}px"></div>` : nothing}
            </div>
        `
    }

    private renderNode(node: PageNode, path: NodePath): TemplateResult {
        const children = Array.isArray(node.content) ? node.content : []
        // A component's other lists — a Listing's toolbar/filters/columns, a Form's buttons, a
        // TabLayout's tabs — are shown as labelled groups, so every part of the page is reachable.
        const slots = presentSlots(node)
        const hasChildren = children.length > 0 || slots.length > 0
        const key = pathToId(path)
        const isCollapsed = this.collapsed.has(key)
        const isSel = this.pathEq(path, this.selectedPath)
        // Slot items sit one level deeper than their group header.
        const depth = path.length + path.filter((p) => typeof p === 'string').length
        const dragged = this.drag?.active && this.pathEq(path, this.drag.from)
        const dropInside = this.drop?.where === 'inside' && this.drop.over === key
        return html`
            <div class="row ${isSel ? 'sel' : ''} ${dragged ? 'dragged' : ''} ${dropInside ? 'drop-inside' : ''}" data-path=${key} role="treeitem" aria-level=${depth + 1} aria-selected=${isSel ? 'true' : 'false'}
                 aria-expanded=${hasChildren ? String(!isCollapsed) : nothing} tabindex=${isSel || (!path.length && !this.selectedPath) ? 0 : -1}
                 @keydown=${(e: KeyboardEvent) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); this.select(path) } }} style="padding-left:${0.4 + depth * 0.85}rem"
                 @mousedown=${(e: MouseEvent) => this.onPress(e, path)}
                 @click=${(e: Event) => { e.stopPropagation(); if (!this.suppressClick) this.select(path) }}>
                <span class="caret ${hasChildren ? '' : 'leaf'}"
                      @click=${(e: Event) => { e.stopPropagation(); this.toggle(key) }}
                      >${hasChildren ? (isCollapsed ? '▶' : '▼') : '•'}</span>
                <span class="label">
                    <span class="type">${node.type}</span>
                    <span class="hint">${this.hintOf(node)}</span>
                    ${typeof node.note === 'string' && node.note.trim() ? html`<span class="noted" title=${'Note: ' + node.note}>✎</span>` : nothing}
                </span>
                <span class="actions">
                    <button title="Move up" @click=${(e: Event) => { e.stopPropagation(); this.move(path, -1) }}>↑</button>
                    <button title="Move down" @click=${(e: Event) => { e.stopPropagation(); this.move(path, 1) }}>↓</button>
                    <button title="Delete" @click=${(e: Event) => { e.stopPropagation(); this.del(path) }}>✕</button>
                </span>
            </div>
            ${hasChildren && !isCollapsed
                ? html`${slots.map((k) => this.renderSlot(node, path, k))}${children.map((c, i) => this.renderNode(c, [...path, i]))}`
                : nothing}
        `
    }

    private renderSlot(node: PageNode, path: NodePath, key: string): TemplateResult {
        const items = node[key] as PageNode[]
        const groupKey = pathToId(path) + ':' + key
        const isCollapsed = this.collapsed.has(groupKey)
        return html`
            <div class="slot" style="padding-left:${0.4 + (path.length + 1) * 0.85}rem"
                 @click=${(e: Event) => { e.stopPropagation(); this.toggle(groupKey) }}>
                <span class="caret">${isCollapsed ? '▶' : '▼'}</span>${key} <span class="count">(${items.length})</span>
            </div>
            ${isCollapsed ? nothing : items.map((c, i) => this.renderNode(c, [...path, slotSeg(key, i)]))}`
    }

    /** A short, human hint for a node: its id, label, text, or action — whatever identifies it. */
    private hintOf(node: PageNode): string {
        const pick = (node.id ?? node.label ?? node.text ?? node.actionId ?? node.ref ?? '') as string
        const s = String(pick)
        return s.length > 28 ? s.slice(0, 27) + '…' : s
    }

    private toggle(key: string) {
        const next = new Set(this.collapsed)
        next.has(key) ? next.delete(key) : next.add(key)
        this.collapsed = next
    }

    private select(path: NodePath) {
        this.dispatchEvent(new CustomEvent('node-selected', { detail: { path }, bubbles: true, composed: true }))
    }

    private del(path: NodePath) {
        this.select(path)
        this.dispatchEvent(new CustomEvent('node-delete', { bubbles: true, composed: true }))
    }

    private move(path: NodePath, delta: number) {
        this.select(path)
        this.dispatchEvent(new CustomEvent('node-move', { detail: { delta }, bubbles: true, composed: true }))
    }

    private onPress(e: MouseEvent, path: NodePath) {
        if (e.button !== 0 || !path.length || (e.target as Element).closest('.actions, .caret:not(.leaf)')) return
        this.drag = { from: path, startX: e.clientX, startY: e.clientY, active: false }
        window.addEventListener('mousemove', this.onDragMove, true)
        window.addEventListener('mouseup', this.onDragEnd, true)
    }

    private onDragMove = (e: MouseEvent) => {
        const drag = this.drag
        if (!drag) return
        if (!drag.active) {
            if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < DRAG_THRESHOLD) return
            this.drag = { ...drag, active: true }
            document.body.style.userSelect = 'none'
            document.body.style.cursor = 'grabbing'
        }
        const tree = this.renderRoot.querySelector('.tree') as HTMLElement
        const box = tree.getBoundingClientRect()
        // near an edge of a long tree, it scrolls
        if (e.clientY < box.top + 20) tree.scrollTop -= 8
        else if (e.clientY > box.bottom - 20) tree.scrollTop += 8
        this.drop = this.dropAt(e.clientX, e.clientY, tree, box)
    }

    private dropAt(x: number, y: number, tree: HTMLElement, box: DOMRect) {
        if (!this.doc || !this.drag || x < box.left || x > box.right) return null
        const rows = [...tree.querySelectorAll<HTMLElement>('.row')]
        const row = rows.find((r) => { const b = r.getBoundingClientRect(); return y >= b.top && y < b.bottom })
        const over = idToPath(row?.dataset.path)
        if (!row || !over) return null
        const r = row.getBoundingClientRect()
        const drop = layersDrop(this.doc, this.drag.from, over, (y - r.top) / r.height)
        if (!drop) return null
        const key = row.dataset.path!
        if (drop.where === 'inside') return { ...drop, over: key }
        // after an open container is after everything in it
        const lastOfIt = rows.filter((other) => other === row || other.dataset.path!.startsWith(key + '-')).pop()!
        const edge = drop.where === 'before' ? r.top : lastOfIt.getBoundingClientRect().bottom
        return { ...drop, over: key, line: { top: edge - box.top + tree.scrollTop - 1, left: parseFloat(getComputedStyle(row).paddingLeft) || 0 } }
    }

    private onDragEnd = () => {
        const { drag, drop } = this
        this.endDrag()
        if (!drag?.active) return
        this.suppressClick = true
        window.setTimeout(() => { this.suppressClick = false }, 0)
        if (drop?.to) this.dispatchEvent(new CustomEvent('node-moved', { detail: { from: drag.from, to: drop.to }, bubbles: true, composed: true }))
        else if (drop?.delta) this.move(drag.from, drop.delta)
    }

    private endDrag() {
        window.removeEventListener('mousemove', this.onDragMove, true)
        window.removeEventListener('mouseup', this.onDragEnd, true)
        if (this.drag?.active) {
            document.body.style.removeProperty('user-select')
            document.body.style.removeProperty('cursor')
        }
        this.drag = null
        this.drop = null
    }

    private pathEq(a: NodePath, b: NodePath | null): boolean {
        return !!b && a.length === b.length && a.every((v, i) => v === b[i])
    }
}

declare global {
    interface HTMLElementTagNameMap { 'editor-outline': EditorOutline }
}
