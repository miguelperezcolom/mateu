import { ifDefined } from 'lit/directives/if-defined.js'
import { css, html, LitElement, nothing, TemplateResult } from "lit";
import { customElement, property, state } from 'lit/decorators.js';
import OrgNode from "@mateu/shared/apiClients/dtos/componentmetadata/OrgNode";
import { onActivate, buttonRole, tabStop } from '@infra/a11y/activate.ts';
import { activatableFocusStyles } from '@infra/a11y/focusStyles.ts';
import { announce } from '@infra/a11y/announcer.ts';
import { chromeText, chromeTextf } from '@infra/ui/chromeTexts.ts';
import { isImageAddress } from "./avatarAddress";
import { focusView, initialFocus, initialsOf, isFocusDisplay, MAX_VISIBLE_ANCESTORS, treeConnectors, visibleAncestors } from '@infra/ui/orgChartModel.ts';
import { cssColorOf } from './cssColor'

/**
 * Dependency-free top-down org chart: each node is a card; its children sit in a row below,
 * connected by CSS pseudo-element lines (classic org-chart connectors). A node with an actionId is
 * clickable and dispatches the standard action-requested event. DS-neutral, dark-mode aware,
 * horizontally scrollable.
 *
 * With `display="focus"` it shows ONE node at a time instead (like Redwood's hierarchy viewer): its
 * chain of ancestors above (a long chain collapsed behind a "N more levels" toggle), the node as a
 * prominent card, and its children as a grid below. Clicking an ancestor or a child moves the focus
 * there client-side (the whole tree is on the wire); a node's action runs from its name.
 */
@customElement('mateu-org-chart')
export class MateuOrgChart extends LitElement {

    @property({ attribute: false })
    root: OrgNode | undefined

    /** "tree" (default; null reads as tree) | "focus". */
    @property({ attribute: false })
    display: string | undefined

    /** Id of the node a focused chart opens on (null/unknown: the root). Not `focus`: that is HTMLElement's method. */
    @property({ attribute: false })
    focusId: string | undefined

    @state()
    private focusedNode: OrgNode | undefined

    @state()
    private ancestorsExpanded = false

    /** Set when the user moved the focus: the new focused card takes the keyboard focus after rendering. */
    private moveKeyboardFocus = false

    static styles = css`
        :host {
            display: block;
            width: 100%;
            overflow-x: auto;
            font-size: var(--lumo-font-size-s, .875rem);
        }
        .tree {
            display: inline-flex;
            padding: .5rem 1rem 1rem;
            min-width: 100%;
            justify-content: center;
        }
        /* The tree's connectors are real elements (treeConnectors): a line DOWN from a parent, the
           sibling bar from the first child's centre to the last's, a line UP into each child. */
        .tree ul {
            display: flex;
            justify-content: center;
            list-style: none;
            margin: 0;
            padding: 0;
        }
        .tree li {
            display: flex;
            flex-direction: column;
            align-items: center;
            position: relative;
            padding: 1.1rem .4rem 0;
        }
        .tree li.root { padding-top: 0; }
        .tree .line {
            position: absolute;
            background: var(--lumo-contrast-20pct, #cbd5e1);
        }
        .tree .up { top: 0; left: 50%; width: 2px; height: 1.1rem; transform: translateX(-1px); }
        .tree .bar { top: 0; height: 2px; width: 50%; }
        .tree .bar.left { left: 0; }
        .tree .bar.right { right: 0; }
        .tree .down {
            width: 2px;
            height: 1.1rem;
            background: var(--lumo-contrast-20pct, #cbd5e1);
        }
        .node {
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: .1rem;
            padding: .5rem .75rem;
            border: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.1));
            border-radius: var(--lumo-border-radius-m, 8px);
            background: var(--lumo-base-color, #fff);
            min-width: 7rem;
            box-shadow: 0 1px 2px rgba(0,0,0,.05);
            text-align: center;
        }
        /* the author's colour: a dot beside the name, never a bar on the edge */
        .dot { display: inline-block; flex: none; width: .5rem; height: .5rem; border-radius: 50%; margin-inline-end: .35rem; vertical-align: .05em; background: var(--mateu-org-accent); }
        .node.clickable { cursor: pointer; }
        .node.clickable:hover { border-color: var(--lumo-primary-color, #1a73e8); }
        .avatar {
            width: 1.7rem;
            height: 1.7rem;
            border-radius: 50%;
            background: var(--lumo-contrast-10pct, #eee);
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: .9rem;
            overflow: hidden;
        }
        .avatar img { width: 100%; height: 100%; object-fit: cover; }
        .title { font-weight: 600; color: var(--lumo-body-text-color, #222); }
        .subtitle { color: var(--lumo-secondary-text-color, #888); font-size: var(--lumo-font-size-xs, .72rem); }

        /* ---- display = focus ---- */
        .focus-view {
            display: flex;
            flex-direction: column;
            align-items: center;
            padding: .5rem 1rem 1rem;
            box-sizing: border-box;
            width: 100%;
        }
        .chain {
            list-style: none;
            margin: 0;
            padding: 0;
            display: flex;
            flex-direction: column;
            align-items: center;
            width: 100%;
        }
        .chain > li, .focused-wrap.has-children {
            position: relative;
            display: flex;
            justify-content: center;
            width: 100%;
            padding: 0 0 1.1rem;
        }
        /* the vertical line joining each level to the next one */
        .chain > li::after, .focused-wrap.has-children::after {
            content: '';
            position: absolute;
            bottom: 0;
            left: 50%;
            height: 1.1rem;
            width: 2px;
            transform: translateX(-1px);
            background: var(--lumo-contrast-20pct, #cbd5e1);
        }
        .focused-wrap { display: flex; justify-content: center; width: 100%; }
        .levels {
            font: inherit;
            font-size: var(--lumo-font-size-xs, .75rem);
            color: var(--lumo-primary-text-color, var(--lumo-primary-color, #1a73e8));
            background: var(--lumo-base-color, #fff);
            border: 1px dashed var(--lumo-contrast-30pct, #94a3b8);
            border-radius: 999px;
            padding: .2rem .75rem;
            cursor: pointer;
        }
        .levels:hover { border-style: solid; }
        .card {
            position: relative;
            display: flex;
            align-items: center;
            gap: .6rem;
            box-sizing: border-box;
            padding: .5rem .75rem;
            border: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.1));
            border-radius: var(--lumo-border-radius-m, 8px);
            background: var(--lumo-base-color, #fff);
            box-shadow: var(--lumo-box-shadow-xs, 0 1px 2px rgba(0,0,0,.05));
            text-align: left;
            min-width: 0;
        }
        .card.ancestor { width: min(100%, 20rem); }
        .card.child { width: 100%; height: 100%; }
        .card.ancestor:hover, .card.child:hover { border-color: var(--lumo-primary-color, #1a73e8); }
        .card .text { display: flex; flex-direction: column; min-width: 0; }
        .card .title, .card .subtitle, .card .count { overflow: hidden; text-overflow: ellipsis; }
        .card .count { color: var(--lumo-tertiary-text-color, #999); font-size: var(--lumo-font-size-xxs, .68rem); }
        .card.focused {
            flex-direction: column;
            text-align: center;
            gap: .3rem;
            width: min(100%, 22rem);
            padding: 1rem 1.25rem;
            border-color: var(--lumo-primary-color, #1a73e8);
            box-shadow: var(--lumo-box-shadow-s, 0 2px 8px rgba(0,0,0,.08));
        }
        .card.focused:focus-visible {
            outline: 2px solid var(--lumo-primary-color, #3b5bdb);
            outline-offset: 2px;
        }
        .card.focused .text { align-items: center; }
        .card.focused .title { font-size: var(--lumo-font-size-l, 1.125rem); }
        .card.focused .subtitle { font-size: var(--lumo-font-size-s, .875rem); }
        .card .avatar { flex: none; font-size: var(--lumo-font-size-xs, .75rem); font-weight: 600; color: var(--lumo-secondary-text-color, #666); }
        .card.focused .avatar { width: 3.5rem; height: 3.5rem; font-size: var(--lumo-font-size-xl, 1.25rem); }
        /* the whole card moves the focus: a native button stretched over it */
        .hit {
            position: absolute;
            inset: 0;
            margin: 0;
            padding: 0;
            border: 0;
            background: transparent;
            border-radius: inherit;
            cursor: pointer;
        }
        .hit:focus-visible {
            outline: 2px solid var(--lumo-primary-color, #3b5bdb);
            outline-offset: 2px;
        }
        /* the name runs the node's action: a link-style button above the stretched one */
        .title.link {
            position: relative;
            z-index: 1;
            font: inherit;
            font-weight: 600;
            text-align: inherit;
            padding: 0;
            border: 0;
            background: none;
            color: var(--lumo-primary-text-color, var(--lumo-primary-color, #1a73e8));
            cursor: pointer;
            max-width: 100%;
        }
        .card.focused .title.link { font-size: var(--lumo-font-size-l, 1.125rem); }
        .title.link:hover { text-decoration: underline; }
        .title.link:focus-visible {
            outline: 2px solid var(--lumo-primary-color, #3b5bdb);
            outline-offset: 2px;
            border-radius: var(--lumo-border-radius-s, 4px);
        }
        .reports { width: 100%; margin-top: .25rem; }
        .reports-heading {
            font-weight: 600;
            color: var(--lumo-secondary-text-color, #666);
            font-size: var(--lumo-font-size-s, .875rem);
            margin: 0 0 .5rem;
            text-align: center;
        }
        .grid {
            list-style: none;
            margin: 0;
            padding: 0;
            display: grid;
            gap: .6rem;
            grid-template-columns: repeat(auto-fill, minmax(min(100%, 13rem), 1fr));
        }
    
        ${activatableFocusStyles}
    `

    private clickNode(node: OrgNode) {
        if (!node.actionId) {
            return
        }
        this.dispatchEvent(new CustomEvent('action-requested', {
            detail: { actionId: node.actionId, parameters: { _clickedNode: node } },
            bubbles: true,
            composed: true
        }))
    }

    private renderNode(node: OrgNode, index = 0, count = 1, isRoot = true): TemplateResult {
        const avatar = node.avatar
        const isImg = isImageAddress(avatar)
        const lines = treeConnectors(index, count, isRoot)
        const children = node.children ?? []
        return html`
            <li class="${isRoot ? 'root' : nothing}">
                ${lines.up ? html`<span class="line up" aria-hidden="true"></span>` : nothing}
                ${lines.left ? html`<span class="line bar left" aria-hidden="true"></span>` : nothing}
                ${lines.right ? html`<span class="line bar right" aria-hidden="true"></span>` : nothing}
                <div role=${ifDefined(buttonRole(!!node.actionId))} tabindex=${ifDefined(tabStop(!!node.actionId))} class="node ${node.actionId ? 'clickable' : ''}"
                     style="${this.accent(node)}"
                     @click="${() => this.clickNode(node)}" @keydown="${onActivate(() => this.clickNode(node))}">
                    ${avatar ? html`<span class="avatar">${isImg ? html`<img src="${avatar}" alt="">` : avatar}</span>` : nothing}
                    <span class="title">${this.dot(node)}${node.title}</span>
                    ${node.subtitle ? html`<span class="subtitle">${node.subtitle}</span>` : nothing}
                </div>
                ${children.length
                    ? html`<span class="down" aria-hidden="true"></span>
                        <ul>${children.map((child, i) => this.renderNode(child, i, children.length, false))}</ul>`
                    : nothing}
            </li>
        `
    }

    protected willUpdate(changed: Map<PropertyKey, unknown>) {
        // new data from the server (a new root or focus): start over on the requested node
        if (changed.has('root') || changed.has('focusId')) {
            this.focusedNode = initialFocus(this.root, this.focusId)
            this.ancestorsExpanded = false
        }
    }

    protected updated() {
        if (this.moveKeyboardFocus) {
            this.moveKeyboardFocus = false
            this.renderRoot.querySelector<HTMLElement>('.card.focused')?.focus()
        }
    }

    private moveFocus(node: OrgNode) {
        this.focusedNode = node
        this.ancestorsExpanded = false
        this.moveKeyboardFocus = true
        announce(chromeTextf('orgFocused', { name: node.title ?? '' }))
    }

    private renderAvatar(node: OrgNode) {
        const avatar = node.avatar
        if (isImageAddress(avatar)) {
            return html`<span class="avatar"><img src="${avatar}" alt=""></span>`
        }
        return html`<span class="avatar" aria-hidden="true">${avatar || initialsOf(node.title)}</span>`
    }

    private renderTitle(node: OrgNode) {
        return node.actionId
            ? html`<button type="button" class="title link" @click="${() => this.clickNode(node)}">${this.dot(node)}${node.title}</button>`
            : html`<span class="title">${this.dot(node)}${node.title}</span>`
    }

    private dot(node: OrgNode) {
        return cssColorOf(node.color) ? html`<span class="dot" aria-hidden="true"></span>` : nothing
    }

    private accent(node: OrgNode) {
        const color = cssColorOf(node.color)
        return color ? `--mateu-org-accent: ${color};` : ''
    }

    /** An ancestor or a child: the card moves the focus to it, its name runs its action. */
    private renderCard(node: OrgNode, kind: 'ancestor' | 'child') {
        const label = [node.title, node.subtitle].filter(Boolean).join(', ')
        const reports = node.children?.length ?? 0
        return html`
            <div class="card ${kind}" style="${this.accent(node)}">
                <button type="button" class="hit" aria-label="${chromeTextf('orgFocusOn', { name: label })}"
                        @click="${() => this.moveFocus(node)}"></button>
                ${this.renderAvatar(node)}
                <span class="text">
                    ${this.renderTitle(node)}
                    ${node.subtitle ? html`<span class="subtitle">${node.subtitle}</span>` : nothing}
                    ${kind === 'child' && reports ? html`<span class="count">${chromeTextf('orgReportsCount', { count: reports })}</span>` : nothing}
                </span>
            </div>
        `
    }

    private renderFocus(): TemplateResult {
        const view = focusView(this.root, this.focusedNode)!
        const { hidden, visible } = visibleAncestors(view.ancestors, this.ancestorsExpanded)
        const collapsible = view.ancestors.length > MAX_VISIBLE_ANCESTORS
        const node = view.node
        return html`
            <section class="focus-view" aria-label="${chromeText('orgHierarchy')}">
                ${view.ancestors.length ? html`
                    <ol class="chain">
                        ${collapsible ? html`
                            <li>
                                <button type="button" class="levels" aria-expanded="${this.ancestorsExpanded ? 'true' : 'false'}"
                                        @click="${() => { this.ancestorsExpanded = !this.ancestorsExpanded }}">
                                    ${this.ancestorsExpanded ? chromeText('orgFewerLevels') : chromeTextf('orgMoreLevels', { count: hidden })}
                                </button>
                            </li>` : nothing}
                        ${visible.map((a) => html`<li>${this.renderCard(a, 'ancestor')}</li>`)}
                    </ol>` : nothing}
                <div class="focused-wrap ${view.children.length ? 'has-children' : ''}">
                    <div class="card focused" tabindex="-1" aria-current="true" style="${this.accent(node)}">
                        ${this.renderAvatar(node)}
                        <span class="text">
                            ${this.renderTitle(node)}
                            ${node.subtitle ? html`<span class="subtitle">${node.subtitle}</span>` : nothing}
                        </span>
                    </div>
                </div>
                ${view.children.length ? html`
                    <div class="reports">
                        <div class="reports-heading" id="reports-heading">${chromeTextf('orgReports', { count: view.children.length })}</div>
                        <ul class="grid" aria-labelledby="reports-heading">
                            ${view.children.map((c) => html`<li>${this.renderCard(c, 'child')}</li>`)}
                        </ul>
                    </div>` : nothing}
            </section>
        `
    }

    render() {
        if (!this.root) {
            return html``
        }
        if (isFocusDisplay(this.display)) {
            return this.renderFocus()
        }
        return html`<div class="tree"><ul>${this.renderNode(this.root)}</ul></div>`
    }
}

declare global {
    interface HTMLElementTagNameMap {
        "mateu-org-chart": MateuOrgChart
    }
}
