import { LitElement, html, css, nothing, type PropertyValues, type TemplateResult } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import { STEP_TYPES, stepParam, type RawStep } from '../model/flowEditor'
import {
    BRANCHES, BRANCH_LABEL, branchesOf, conditionProblem, fold, indexOfStep, insertStep, isFolded, isKnown, isMapping, isTypeLocked,
    listAt, listOfStep, moveStep, moveStepIn, moveStepOut, parentOf, patchStep, removeStep, setStepType, stepAt, stepsInside,
    takesBranches, typeOf, unshownKeys, visibleSteps, type Branch, type ListPath, type StepEdit, type StepPath,
} from '../model/stepTree'
import type { ComboOption } from '../widgets/comboModel'
import '../widgets/ve-combo'
import '../widgets/ve-select'

/**
 * The steps of one flow, nested as they run: a RunAction's `onSuccess` / `onError` hang from it, at
 * any depth. The page's Actions panel, the app shell and the action catalogue all edit flows with it.
 * It holds no copy: `.steps` is the raw list of the file, every edit goes out as `steps-changed`
 * {steps} and comes back through `.steps`.
 *
 * Keyboard, on a step's row: ↑ ↓ Home End walk the tree, → ← open, close and go to the parent; Enter
 * goes into its fields and Escape comes back; Alt+↑ ↓ move it, Alt+→ puts it into the RunAction above,
 * Alt+← takes it out; Insert (or +) adds one after it, Delete removes it. In a field, keys are the field's.
 */
@customElement('step-tree')
export class StepTree extends LitElement {
    static styles = css`
        :host { display: block; font: 13px var(--ve-font, system-ui); color: inherit; }
        .list { display: flex; flex-direction: column; gap: 0.25rem; padding-left: 0.5rem; border-left: 2px solid var(--ve-border, #e9ebef); }
        .branch { margin: 0.25rem 0 0.25rem 1.6rem; }
        .branch-head { display: flex; align-items: center; gap: 0.4rem; margin-bottom: 0.2rem; font-size: var(--lumo-font-size-xxs, 11px); font-weight: 600; color: var(--ve-secondary, #6b7280); }
        .step { display: flex; align-items: center; gap: 0.35rem; flex-wrap: wrap; border-radius: 6px; padding: 0.1rem 0.2rem; }
        .step:focus-visible { outline: 2px solid var(--ve-primary, #2563eb); outline-offset: 1px; }
        .num { min-width: 1.4rem; text-align: right; font-size: var(--lumo-font-size-xxs, 11px); color: var(--ve-tertiary, #8b93a1); }
        .fold { width: 1.4rem; padding: 0; border-color: transparent; background: none; }
        ve-select { width: 9rem; flex: none; font: 13px var(--ve-font, system-ui); }
        .param { flex: 2 1 9rem; min-width: 7rem; }
        .when { flex: 2 1 11rem; min-width: 9rem; display: flex; align-items: center; gap: 0.3rem; font-size: var(--lumo-font-size-xxs, 11px); color: var(--ve-secondary, #6b7280); }
        input { box-sizing: border-box; width: 100%; height: 30px; padding: 0.35rem 0.45rem; font: 13px var(--ve-font, system-ui); background: var(--ve-base, #fff);
                color: var(--ve-text, #111827); border: 1px solid var(--ve-input-border, #d7dade); border-radius: 6px; }
        .when input { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: var(--lumo-font-size-xs, 12px); }
        input[aria-invalid="true"] { border-color: var(--ve-error, #b00020); }
        .problem { flex: 1 0 100%; padding-left: 1.8rem; font-size: var(--lumo-font-size-xs, 12px); color: var(--ve-error, #b00020); }
        .tools { display: flex; gap: 0.25rem; margin-left: auto; }
        .note { font-size: var(--lumo-font-size-xxs, 11px); color: var(--ve-tertiary, #8b93a1); }
        .kept { flex: 1; }
        button { padding: 0.2rem 0.45rem; min-height: 26px; font: 12px var(--ve-font, system-ui); color: inherit; background: var(--ve-base, #fff);
                 border: 1px solid var(--ve-input-border, #d7dade); border-radius: 6px; cursor: pointer; }
        button:focus-visible, input:focus-visible { outline: 2px solid var(--ve-primary, #2563eb); outline-offset: 1px; }
        button:disabled { opacity: .4; cursor: default; }
        button.del { color: var(--ve-error, #b00020); }
        .adds { display: flex; gap: 0.35rem; margin-left: 1.6rem; }
        .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    `

    /** The raw `steps:` of the file. */
    @property({ attribute: false }) steps: RawStep[] = []
    @property({ attribute: false }) routeOptions: ComboOption[] = []
    @property({ attribute: false }) actionOptions: ComboOption[] = []
    /** What flow this is, for a screen reader. */
    @property() label = 'Steps'

    /** The row Tab lands on. */
    @state() private current = '0'
    /** A condition as it is being typed: checked at every key, written when the field is left. */
    @state() private typing?: { key: string; text: string }
    @state() private said = ''
    private focusNext?: string
    /** The focus waits for the edit to come back in `.steps`: the row it goes to is not drawn before. */
    private awaitingSteps = false

    protected willUpdate(changed: PropertyValues) {
        if (!changed.has('steps')) return
        this.typing = undefined
        const shown = visibleSteps(this.steps).map(keyOf)
        if (!shown.includes(this.current)) this.current = shown[0] ?? '0'
    }

    protected updated(changed: PropertyValues) {
        const key = this.focusNext
        if (key === undefined || (this.awaitingSteps && !changed.has('steps'))) return
        this.awaitingSteps = false
        this.focusNext = undefined
        const to = this.row(key) ?? this.renderRoot.querySelector<HTMLElement>('.add-root')
        if (to?.dataset.path) this.current = to.dataset.path
        to?.focus()
        to?.scrollIntoView?.({ block: 'nearest' })
    }

    render() {
        return html`
            <div role="tree" aria-label=${this.label} class="list root">
                ${this.steps.map((s, i) => this.step(s, [i]))}
            </div>
            <div class="adds" style="margin: 0.35rem 0 0"><button class="add-root" @click=${() => this.add([], this.steps.length)}>+ Step</button></div>
            <div class="sr" role="status">${this.said}</div>`
    }

    private step(s: RawStep, path: StepPath): TemplateResult {
        const key = keyOf(path)
        const size = listAt(this.steps, listOfStep(path))?.length ?? 0
        const run = typeOf(s) === 'RunAction'
        const branches = run ? branchesOf(s) : []
        const open = !isFolded(s)
        const inside = stepsInside(s)
        const text = this.typing?.key === key ? this.typing.text : whenText(s)
        const problem = conditionProblem(text)
        const index = indexOfStep(path)
        const missing = run && open ? BRANCHES.filter((b) => !branches.some((x) => x.branch === b)) : []
        return html`
            <div class="step" role="treeitem" data-path=${key} tabindex=${key === this.current ? 0 : -1}
                 aria-level=${(path.length + 1) / 2} aria-posinset=${index + 1} aria-setsize=${size}
                 aria-expanded=${branches.length ? String(open) : nothing} aria-label=${describe(s, path)}
                 @focus=${() => (this.current = key)} @keydown=${(e: KeyboardEvent) => this.onKey(e, path)}>
                ${branches.length
                    ? html`<button class="fold" tabindex="-1" aria-label=${open ? 'Close' : `Open (${inside} inside)`} @click=${() => this.setFold(s, open)}>${open ? '▾' : '▸'}</button>`
                    : html`<span class="fold"></span>`}
                <span class="num">${numberOf(path)}</span>
                ${this.fields(s, path)}
                ${isKnown(s) ? html`<label class="when">when
                    <input class="when-input" .value=${text} placeholder="always" spellcheck="false" aria-invalid=${problem ? 'true' : 'false'}
                           aria-describedby=${problem ? `p-${key}` : nothing}
                           @input=${(e: Event) => (this.typing = { key, text: (e.target as HTMLInputElement).value })}
                           @change=${(e: Event) => this.emit(patchStep(this.steps, path, { when: (e.target as HTMLInputElement).value.trim() || undefined }))} /></label>` : ''}
                <span class="tools"><button tabindex="-1" title="Move up (Alt+↑)" aria-label="Move up" ?disabled=${!moveStep(this.steps, path, -1)} @click=${() => this.relocate(moveStep(this.steps, path, -1))}>↑</button>
                <button tabindex="-1" title="Move down (Alt+↓)" aria-label="Move down" ?disabled=${!moveStep(this.steps, path, 1)} @click=${() => this.relocate(moveStep(this.steps, path, 1))}>↓</button>
                <button tabindex="-1" title="Out of this branch (Alt+←)" aria-label="Move out of the branch" ?disabled=${!moveStepOut(this.steps, path)} @click=${() => this.relocate(moveStepOut(this.steps, path))}>⇤</button>
                <button tabindex="-1" title="Into the RunAction above (Alt+→)" aria-label="Move into the RunAction above" ?disabled=${!moveStepIn(this.steps, path)} @click=${() => this.relocate(moveStepIn(this.steps, path))}>⇥</button>
                <button tabindex="-1" class="del" title=${removeTitle(inside)} aria-label=${removeTitle(inside)} @click=${() => this.removeAt(path)}>✕</button></span>
                ${problem ? html`<div class="problem" id=${`p-${key}`} role="status">${problem}</div>` : ''}
            </div>
            ${open ? branches.map(({ branch, list }) => this.branch(path, branch, list)) : ''}
            ${missing.length && takesBranches(this.steps, path) ? html`<div class="adds">${missing.map((b) => html`<button title=${b === 'onSuccess'
                ? 'The flow waits for the action: these steps run once it succeeded' : 'The flow waits for the action: these steps run if it fails'}
                @click=${() => this.add([...path, b], 0)}>+ ${BRANCH_LABEL[b]}</button>`)}</div>` : ''}`
    }

    private fields(s: RawStep, path: StepPath): TemplateResult {
        const type = typeOf(s)
        if (!isMapping(s) || (type && !isKnown(s))) {
            return html`<code>${isMapping(s) ? type : JSON.stringify(s)}</code>
                <span class="note kept">Not a step this version knows: kept as written. A flow with one does not run.</span>`
        }
        const p = stepParam(type)
        const locked = isTypeLocked(s)
        const kept = unshownKeys(s)
        const set = (e: Event) => p && this.emit(patchStep(this.steps, path, { [p.key]: (e.target as HTMLInputElement).value || undefined }))
        return html`
            <ve-select title=${locked && type === 'RunAction' ? 'Remove its branches to change it: only a RunAction has them' : nothing}
                       @change=${(e: Event) => this.emit(setStepType(this.steps, path, (e.target as HTMLSelectElement).value))}>
                ${type ? '' : html`<option value="" selected>(no type)</option>`}
                ${STEP_TYPES.map((t) => html`<option value=${t} ?selected=${t === type} ?disabled=${locked && t !== type && t !== 'RunAction'}>${t}</option>`)}
            </ve-select>
            ${!p ? html`<span class="param"></span>`
                : p.key === 'event'
                    ? html`<input class="param" placeholder=${p.label} aria-label=${p.label} .value=${text(s[p.key])} @change=${set} />`
                    : html`<ve-combo class="param" placeholder=${p.label} .value=${text(s[p.key])}
                                     .options=${p.key === 'route' ? this.routeOptions : this.actionOptions} @change=${set}></ve-combo>`}
            ${kept.length ? html`<span class="note">${kept.join(', ')} kept as written</span>` : ''}`
    }

    private branch(path: StepPath, branch: Branch, list?: RawStep[]): TemplateResult {
        const at: ListPath = [...path, branch]
        const label = `${BRANCH_LABEL[branch]} of step ${numberOf(path)}`
        return html`<div class="branch" role="group" aria-label=${label} data-branch=${keyOf(at)}>
            <div class="branch-head"><span>${BRANCH_LABEL[branch]}</span>
                ${list ? html`<button aria-label=${`Add a step ${label}`} @click=${() => this.add(at, list.length)}>+ Step</button>
                    ${list.length ? '' : html`<span class="note">${branch === 'onSuccess' ? 'nothing more to do, but the flow waits' : 'nothing to do if it fails'}</span>
                        <button class="del" aria-label=${`Remove the empty ${label}`} @click=${() => this.dropBranch(path, branch)}>✕</button>`}`
                    : html`<span class="note">not a list of steps: kept as written. The flow does not run.</span>`}
            </div>
            ${list?.length ? html`<div class="list">${list.map((s, i) => this.step(s, [...at, i]))}</div>` : ''}
        </div>`
    }

    // --- edits ---

    private emit(steps: RawStep[], focus?: StepPath) {
        if (focus) {
            this.focusNext = keyOf(focus)
            this.awaitingSteps = true
            // an edit the editor refused (the file does not load) never comes back: the focus stays
            setTimeout(() => { if (this.awaitingSteps) { this.awaitingSteps = false; this.focusNext = undefined } }, 500)
        }
        this.dispatchEvent(new CustomEvent('steps-changed', { detail: { steps }, bubbles: true, composed: true }))
    }

    private goTo(path: StepPath) {
        this.current = this.focusNext = keyOf(path)
        this.requestUpdate()
    }

    private add(list: ListPath, index: number) {
        if (list.length) fold(stepAt(this.steps, list.slice(0, -1)), false)
        const edit = insertStep(this.steps, list, index)
        this.said = `Step ${numberOf(edit.path)} added${where(edit.path)}.`
        this.emit(edit.steps, edit.path)
    }

    private relocate(edit?: StepEdit) {
        if (!edit) return
        const parent = parentOf(edit.path)
        if (parent) fold(stepAt(edit.steps, parent), false) // moved into a folded one: show where it went
        const size = listAt(edit.steps, listOfStep(edit.path))?.length
        this.said = `Moved: now ${indexOfStep(edit.path) + 1} of ${size}${where(edit.path)}.`
        this.emit(edit.steps, edit.path)
    }

    private removeAt(path: StepPath) {
        const inside = stepsInside(stepAt(this.steps, path))
        const next = removeStep(this.steps, path)
        const left = listAt(next, listOfStep(path))?.length ?? 0
        const i = indexOfStep(path)
        this.said = `Step removed${inside ? ` with the ${inside} inside it` : ''}. Undo brings ${inside ? 'them' : 'it'} back.`
        this.emit(next, left ? [...listOfStep(path), Math.min(i, left - 1)] : parentOf(path) ?? [0])
    }

    private dropBranch(path: StepPath, branch: Branch) {
        this.said = `${BRANCH_LABEL[branch]} removed.`
        this.emit(patchStep(this.steps, path, { [branch]: undefined }), path)
    }

    private setFold(s: RawStep, on: boolean) {
        fold(s, on)
        const shown = visibleSteps(this.steps).map(keyOf)
        if (!shown.includes(this.current)) this.current = shown.filter((k) => this.current.startsWith(`${k}.`)).at(-1) ?? shown[0]
        this.requestUpdate()
    }

    // --- keyboard ---

    private onKey(e: KeyboardEvent, path: StepPath) {
        const row = e.currentTarget as HTMLElement
        if (e.composedPath()[0] !== row) {
            // in a field (or on a button): the keys are its own, but Escape comes back to the row
            if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); e.stopPropagation(); row.focus() }
            return
        }
        if (e.metaKey || e.ctrlKey) return // undo, save: the editor's and the IDE's
        const handled = e.altKey ? this.moveKey(e.key, path) : this.rowKey(e.key, path, row)
        if (handled) { e.preventDefault(); e.stopPropagation() }
    }

    private moveKey(key: string, path: StepPath): boolean {
        const s = this.steps
        switch (key) {
            case 'ArrowUp': this.relocate(moveStep(s, path, -1)); return true
            case 'ArrowDown': this.relocate(moveStep(s, path, 1)); return true
            case 'ArrowRight': this.relocate(moveStepIn(s, path)); return true
            case 'ArrowLeft': this.relocate(moveStepOut(s, path)); return true
            default: return false
        }
    }

    private rowKey(key: string, path: StepPath, row: HTMLElement): boolean {
        const shown = visibleSteps(this.steps)
        const at = shown.findIndex((p) => keyOf(p) === keyOf(path))
        const go = (p?: StepPath) => { if (p) this.goTo(p) }
        const s = stepAt(this.steps, path)
        const branches = typeOf(s) === 'RunAction' ? branchesOf(s) : []
        switch (key) {
            case 'ArrowDown': go(shown[at + 1]); return true
            case 'ArrowUp': go(shown[at - 1]); return true
            case 'Home': go(shown[0]); return true
            case 'End': go(shown.at(-1)); return true
            case 'ArrowRight':
                if (branches.length && isFolded(s)) this.setFold(s, false)
                else if (shown[at + 1]?.length > path.length) go(shown[at + 1])
                return true
            case 'ArrowLeft':
                if (branches.length && !isFolded(s)) this.setFold(s, true)
                else go(parentOf(path))
                return true
            case 'Enter': {
                const field = row.querySelector<HTMLElement>('ve-select, input')
                ;(field?.shadowRoot?.querySelector<HTMLElement>('button, input') ?? field)?.focus()
                return true
            }
            case 'Insert': case '+': this.add(listOfStep(path), indexOfStep(path) + 1); return true
            case 'Delete': case 'Backspace': this.removeAt(path); return true
            // the page's own Escape would change the selection on the canvas
            case 'Escape': return true
            default: return false
        }
    }

    private row(key: string): HTMLElement | null {
        return this.renderRoot.querySelector<HTMLElement>(`.step[data-path="${key}"]`)
    }
}

const keyOf = (path: ListPath): string => path.join('.')
const text = (v: unknown): string => (v === undefined || v === null ? '' : String(v))
const whenText = (s: RawStep): string => (isMapping(s) ? (isMapping(s.when) || Array.isArray(s.when) ? JSON.stringify(s.when) : text(s.when)) : '')
/** `1.2`: the second step in a branch of the first (which branch, its heading says). */
const numberOf = (path: StepPath): string => path.filter((x) => typeof x === 'number').map((x) => (x as number) + 1).join('.')
const removeTitle = (inside: number): string => (inside ? `Remove this step and the ${inside} inside it` : 'Remove this step')

function where(path: StepPath): string {
    const parent = parentOf(path)
    return parent ? `, ${BRANCH_LABEL[path[path.length - 2] as Branch]} of step ${numberOf(parent)}` : ''
}

function describe(s: RawStep, path: StepPath): string {
    const p = stepParam(typeOf(s))
    const what = isMapping(s) ? [typeOf(s) || 'no type', p ? text(s[p.key]) : ''].filter(Boolean).join(' ') : 'kept as written'
    const when = whenText(s)
    return `Step ${numberOf(path)}${where(path)}: ${what}${when ? `, only when ${when}` : ''}`
}

declare global {
    interface HTMLElementTagNameMap { 'step-tree': StepTree }
}
