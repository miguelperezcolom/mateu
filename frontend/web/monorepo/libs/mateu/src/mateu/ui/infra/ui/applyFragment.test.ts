import { describe, expect, it } from 'vitest'
import ComponentElement from './ComponentElement'
import { carrying, heldBy, sentStates } from './echo'
import { ComponentType } from '@mateu/shared/apiClients/dtos/ComponentType'
import { UIFragmentAction } from '@mateu/shared/apiClients/dtos/UIFragmentAction.ts'
import UIFragment from '@mateu/shared/apiClients/dtos/UIFragment'
import ServerSideComponent from '@mateu/shared/apiClients/dtos/ServerSideComponent.ts'

// applyFragment lives on a LitElement, and every branch of it is plain data handling: it decides
// what of the component, the state and the data survives a fragment. Called on a stand-in `this`
// with the handful of members it touches, so the decisions can be asserted without a DOM.
const componentElement = (over: Record<string, any> = {}) => ({
    id: 'target',
    component: undefined as ServerSideComponent | undefined,
    state: {} as Record<string, any>,
    data: {} as Record<string, any>,
    _locallyEdited: new Set<string>(),
    _serverSaid: new Set<string>(),
    _seeded: new Map<string, unknown>(),
    _lastOwnState: undefined as Record<string, any> | undefined,
    callbackToken: '',
    requestUpdate: () => {},
    registerCustomEventListeners: () => {},
    isOverlayChild: () => false,
    triggerOnLoad: () => {},
    applyFragment: ComponentElement.prototype.applyFragment,
    ...over,
})

const serverSide = (serverSideType: string, id = crypto.randomUUID()): ServerSideComponent =>
    ({ id, type: ComponentType.ServerSide, serverSideType, children: [] }) as unknown as ServerSideComponent

const fragment = (component: ServerSideComponent, state: Record<string, any>): UIFragment =>
    ({
        targetComponentId: 'target',
        action: UIFragmentAction.Replace,
        component,
        state,
    }) as unknown as UIFragment

describe('applyFragment', () => {

    it('keeps the state its surroundings put there when a view re-renders itself', () => {
        // The case this exists for: a detail view that polls itself every couple of seconds. Its
        // fragment carries its own state and nothing else, so wiping the map first threw away
        // what the CRUD around it had stored — its chrome vanished on the first refresh.
        const el = componentElement({
            component: serverSide('ProcessDetail'),
            state: { crudChrome: 'back to list', status: 'Running (33%)' },
            data: { rows: [1, 2, 3] },
        })

        el.applyFragment(fragment(serverSide('ProcessDetail'), { status: 'Running (66%)' }))

        expect(el.state.crudChrome).toBe('back to list')
        expect(el.state.status).toBe('Running (66%)')
        expect(el.data.rows).toEqual([1, 2, 3])
    })

    it('wipes the state when a different component replaces this one', () => {
        // The case it was written for, and still the right thing: nothing of the outgoing
        // component may leak into the incoming one.
        const el = componentElement({
            component: serverSide('ProcessDetail'),
            state: { crudChrome: 'back to list' },
            data: { rows: [1, 2, 3] },
        })

        el.applyFragment(fragment(serverSide('SomethingElse'), { title: 'other' }))

        expect(el.state.crudChrome).toBeUndefined()
        expect(el.state.title).toBe('other')
        expect(el.data.rows).toBeUndefined()
    })

    it('keeps everything on ReplaceKeepData, as before', () => {
        const el = componentElement({
            component: serverSide('ProcessDetail'),
            state: { crudChrome: 'back to list' },
            data: { rows: [1] },
        })
        const f = fragment(serverSide('SomethingElse'), { title: 'other' })
        ;(f as any).action = UIFragmentAction.ReplaceKeepData

        el.applyFragment(f)

        expect(el.state.crudChrome).toBe('back to list')
        expect(el.data.rows).toEqual([1])
    })

    it('does not adopt a stale re-bind of an edited field as its own on a state-less fragment', () => {
        // The reproduction from a self-refreshing page (eventconductor's Processes listing: a
        // sibling widget polls every couple of seconds, re-rendering the parent, which re-binds the
        // listing's `.state` with its older copy). The user removed the search chip — _lastOwnState
        // holds the clear ('') — but a poll had already re-bound the pre-clear 'a' into this.state.
        // A data-only search response then reaches applyFragment: adopting this.state wholesale as
        // `_lastOwnState` captured that stale 'a' as "our own", and from then on
        // _keepEditedFieldValues "restored" 'a' on every render — the removed chip reappeared though
        // the search already ignored it. The fix keeps the edited field's own last value for
        // anything the fragment did not carry.
        const el = componentElement({
            component: serverSide('Processes'),
            state: { searchText: 'a', crudChrome: 'x' },        // stale parent re-bind sitting here
            _lastOwnState: { searchText: '', crudChrome: 'x' },  // our own last commit: the clear
            _locallyEdited: new Set(['searchText']),
        })
        el.applyFragment({
            targetComponentId: 'target',
            action: UIFragmentAction.Replace,
            data: { crud: { page: { content: [1] } } },
        } as unknown as UIFragment)
        // the edited field the fragment did not carry keeps our own cleared value, not the stale one
        expect(el._lastOwnState!.searchText).toBe('')
        // and a field the server DID speak about (none here) or chrome we never edited is unaffected
        expect(el._lastOwnState!.crudChrome).toBe('x')
    })

    it('still lets the server override an edited field it carries', () => {
        // The other side of the same coin: when the fragment DOES carry the edited field, the
        // server is authoritative — _lastOwnState must take the server's value, not preserve ours.
        const el = componentElement({
            component: serverSide('Processes'),
            state: { searchText: 'NORMALISED' },
            _lastOwnState: { searchText: 'typed' },
            _locallyEdited: new Set(['searchText']),
        })
        el.applyFragment({
            targetComponentId: 'target',
            action: UIFragmentAction.Replace,
            state: { searchText: 'NORMALISED' },
        } as unknown as UIFragment)
        expect(el._lastOwnState!.searchText).toBe('NORMALISED')
        expect(el._locallyEdited.has('searchText')).toBe(false)
    })

    it('an in-place re-render keeps its OnLoad counts, unless the user wrote since (a returned listing loads again)', () => {
        const onLoad = () => [{ type: 'OnLoad', actionId: 'search', times: 1 }] as any[]
        const rendered = (userWrote: boolean) => {
            const c0 = { ...serverSide('Charges'), triggers: onLoad() } as any
            c0.triggers[0].firedTimes = 1
            const c1 = { ...serverSide('Charges'), triggers: onLoad() } as any
            const el = componentElement({ component: c0, _userWroteSinceRender: userWrote })
            el.applyFragment(fragment(c1, {}))
            return el
        }
        // an OnLoad action answering `this`: still counted as fired, no loop
        expect((rendered(false).component as any).triggers[0].firedTimes).toBe(1)
        // the answer to a user's write: the view loads like on opening, and the flag is spent
        const el = rendered(true)
        expect((el.component as any).triggers[0].firedTimes).toBeUndefined()
        expect((el as any)._userWroteSinceRender).toBe(false)
    })

    it('ignores a fragment aimed at another component', () => {
        const el = componentElement({
            component: serverSide('ProcessDetail'),
            state: { untouched: true },
        })
        const f = fragment(serverSide('ProcessDetail'), { status: 'new' })
        ;(f as any).targetComponentId = 'somebody-else'

        el.applyFragment(f)

        expect(el.state).toEqual({ untouched: true })
    })
})

// Reproduces the "listing goes blank on navigation" race: the row DATA arrives from the search
// straight into this component; a data-less route LOAD then re-renders the parent, which
// re-binds our .data with a fresh EMPTY object. That empty re-bind must not wipe the rows.
// A plain stand-in (like componentElement above): .data is a normal field, so assigning it does
// not run Lit's reactive setter. willUpdate keeps its super binding to LitElement's no-op.
// `willUpdate` is Lit's protected lifecycle hook and stays protected on ComponentElement:
// widening a framework base class's public surface so a test can reach it is the wrong way
// round. This test-only subclass is the single place that reaches it, and it hands the method
// out with its REAL type (a structural cast here would keep compiling if the signature moved).
class WillUpdateProbe extends ComponentElement {
    static readonly hook = WillUpdateProbe.prototype.willUpdate
    // willUpdate delegates the state half to this one, so the stand-in needs the real
    // implementation too — handed out the same way, with its real type.
    static readonly keepEdited = WillUpdateProbe.prototype._keepEditedFieldValues
}

const withProto = (over: Record<string, any>) => ({
    data: {} as Record<string, any>,
    state: {} as Record<string, any>,
    _lastFragmentData: undefined as Record<string, any> | undefined,
    _lastOwnState: undefined as Record<string, any> | undefined,
    _locallyEdited: new Set<string>(),
    _serverSaid: new Set<string>(),
    _seeded: new Map<string, unknown>(),
    _lastViewKey: undefined as string | undefined,
    component: undefined as ServerSideComponent | undefined,
    willUpdate: WillUpdateProbe.hook,
    _keepEditedFieldValues: WillUpdateProbe.keepEdited,
    ...over,
})

describe('willUpdate data preservation', () => {

    it('keeps the rows when a data-less parent re-render re-binds an empty data map', () => {
        const rows = { crud: { page: { content: [1, 2] } } }
        const el = withProto({ data: rows, _lastFragmentData: rows })
        // Lit has already assigned the incoming empty object to .data before willUpdate runs;
        // the previous value (the rows) travels in the changed map.
        el.data = {}
        el.willUpdate(new Map([['data', rows]]) as any)
        expect(el.data).toBe(rows)
    })

    it('respects an authoritative empty data set by our own applyFragment (different view replaces this one)', () => {
        const cleared = {}
        const el = withProto({ data: cleared, _lastFragmentData: cleared })
        el.willUpdate(new Map([['data', { old: 1 }]]) as any)
        expect(el.data).toBe(cleared)
    })

    it('drops the rows when a DIFFERENT view arrives in this reused element', () => {
        // Navigating from one listing to another: Lit reuses this element, so the new view's
        // component and its still-empty data map are bound together. Preserving the previous
        // rows there showed the outgoing listing's rows under the incoming listing's header.
        const rows = { crud: { page: { content: [1, 2] } } }
        const el = withProto({
            data: rows,
            _lastFragmentData: rows,
            _lastViewKey: 'WorkflowDefinitions',
            component: serverSide('Processes'),
        })
        el.data = {}
        el.willUpdate(new Map<string, any>([['data', rows], ['component', serverSide('WorkflowDefinitions')]]) as any)
        expect(el.data).toEqual({})
    })

    it('still keeps the rows when the SAME view re-renders', () => {
        const rows = { crud: { page: { content: [1, 2] } } }
        const el = withProto({
            data: rows,
            _lastFragmentData: rows,
            _lastViewKey: 'Processes',
            component: serverSide('Processes'),
        })
        el.data = {}
        el.willUpdate(new Map([['data', rows]]) as any)
        expect(el.data).toBe(rows)
    })

    it('drops what was typed when ANOTHER definition-only YAML page arrives in this reused element', () => {
        // Every YAML page answers with the same server-side type, so People → Films through the
        // menu looked like the same view and People's search was restored over Films' state.
        const yaml = 'io.mateu.core.application.runaction.SeededYamlPage'
        const people = { ...serverSide(yaml), structureHash: 'people' } as ServerSideComponent
        const films = { ...serverSide(yaml), structureHash: 'films' } as ServerSideComponent
        const own = { searchText: 'sky' }
        const el = withProto({
            state: {},
            _lastOwnState: own,
            _locallyEdited: new Set(['searchText']),
            _lastViewKey: `${yaml}#people`,
            component: films,
        })
        el.willUpdate(new Map<string, any>([['state', own], ['component', people]]) as any)
        expect(el.state).toEqual({})
        expect(el._locallyEdited.size).toBe(0)
    })

    it('still keeps what was typed when the SAME YAML page re-renders', () => {
        const yaml = 'io.mateu.core.application.runaction.SeededYamlPage'
        const own = { searchText: 'sky' }
        const el = withProto({
            state: {},
            _lastOwnState: own,
            _locallyEdited: new Set(['searchText']),
            _lastViewKey: `${yaml}#people`,
            component: { ...serverSide(yaml), structureHash: 'people' } as ServerSideComponent,
        })
        el.willUpdate(new Map<string, any>([['state', own]]) as any)
        expect(el.state).toEqual({ searchText: 'sky' })
    })

    it('lets a non-empty parent re-render through unchanged', () => {
        const fresh = { crud: { page: { content: [9] } } }
        const el = withProto({ data: fresh, _lastFragmentData: { crud: { page: { content: [1] } } } })
        el.willUpdate(new Map([['data', { crud: { page: { content: [1] } } }]]) as any)
        expect(el.data).toBe(fresh)
    })
})

/**
 * The same race one property over. A form field's value lives in `state`, and the parent re-binds
 * `.state` from its own older copy on every render — so a save, which answers first with a
 * view-less fragment and only then with the saved record, paints the pre-edit value in between.
 */
describe('willUpdate keeps what the user typed', () => {

    const edited = (over: Record<string, any> = {}) => withProto({
        _lastViewKey: 'BookingViewModel',
        component: serverSide('BookingViewModel'),
        _locallyEdited: new Set(['leadName']),
        ...over,
    })

    it('restores an edited field when the parent re-binds its older copy', () => {
        // The parent's stale copy is what Lit has assigned (el.state); our own edit is _lastOwnState.
        const el = edited({
            state: { leadName: 'aaayhyyhyyhy', crudChrome: 'back to list' },
            _lastOwnState: { leadName: 'the name just typed', crudChrome: 'back to list' },
        })
        el.willUpdate(new Map([['state', { leadName: 'aaayhyyhyyhy', crudChrome: 'back to list' }]]) as any)
        expect(el.state.leadName).toBe('the name just typed')
    })

    it('takes the parent value for everything the user did not touch', () => {
        const el = edited({
            state: { leadName: 'stale', crudChrome: 'back to list', status: 'Confirmed' },
            _lastOwnState: { leadName: 'typed' },
        })
        el.willUpdate(new Map([['state', { leadName: 'stale', crudChrome: 'back to list', status: 'Confirmed' }]]) as any)
        expect(el.state.leadName).toBe('typed')
        expect(el.state.crudChrome).toBe('back to list')
        expect(el.state.status).toBe('Confirmed')
    })

    it('respects our own change — the keystroke that just happened is not a stale re-bind', () => {
        // Without the identity check this would restore the previous keystroke and the field
        // would refuse to accept typing at all.
        const typed = { leadName: 'ab' }
        const el = edited({ state: typed, _lastOwnState: typed })
        el.willUpdate(new Map([['state', { leadName: 'a' }]]) as any)
        expect(el.state.leadName).toBe('ab')
    })

    it('stops defending a field once a fragment carries it', () => {
        // The server is authoritative again: a server-computed field has to be able to change on
        // screen after the user has touched it.
        const el = componentElement({
            component: serverSide('BookingViewModel'),
            state: { leadName: 'typed' },
            _locallyEdited: new Set(['leadName']),
        })
        el.applyFragment({
            targetComponentId: 'target',
            action: UIFragmentAction.Replace,
            state: { leadName: 'NORMALISED BY THE SERVER' },
        } as unknown as UIFragment)
        expect(el._locallyEdited.has('leadName')).toBe(false)
        expect(el.state.leadName).toBe('NORMALISED BY THE SERVER')
    })

    it('keeps a cleared field cleared when the parent re-binds the pre-clear value', () => {
        // The bug this guards: clearing an edited field (a filter chip's ✕) set the value to '',
        // but the parent re-bound the pre-clear value on top. Restoring `changed.get('state')` there
        // — the value before the re-bind, which is the STALE pre-clear one — resurrected what the
        // user had just removed, so the filter chip came back. The element's own last commit is the
        // clear, and that is what must win.
        const el = edited({
            _locallyEdited: new Set(['searchText']),
            state: { searchText: 'chip-alpha' },   // parent's stale re-bind (pre-clear value)
            _lastOwnState: { searchText: '' },      // our own last commit: the clear
        })
        el.willUpdate(new Map([['state', { searchText: 'chip-alpha' }]]) as any)
        expect(el.state.searchText).toBe('')
    })

    it('does not carry an edit over a re-sent component seeding other values (Save and next)', () => {
        const before = { ...serverSide('BookingViewModel'), initialData: { leadName: 'Ada' } }
        const next = { ...serverSide('BookingViewModel'), initialData: { leadName: 'Grace' } }
        const el = edited({
            state: { leadName: 'Grace' },
            _lastOwnState: { leadName: 'typed over Ada' },
            _lastSeed: before.initialData,
            component: next,
        })
        el.willUpdate(new Map<string, any>([['state', { leadName: 'typed over Ada' }]]) as any)
        expect(el.state.leadName).toBe('Grace')
        expect(el._locallyEdited.has('leadName')).toBe(false)
    })

    it('keeps defending an edit when the parent re-binds the same seeded values', () => {
        const seeded = { leadName: 'Ada' }
        const el = edited({
            state: { leadName: 'Ada' },
            _lastOwnState: { leadName: 'typed' },
            _lastSeed: seeded,
            component: { ...serverSide('BookingViewModel'), initialData: seeded },
        })
        el.willUpdate(new Map<string, any>([['state', { leadName: 'typed' }],
            ['component', { ...serverSide('BookingViewModel'), initialData: seeded }]]) as any)
        expect(el.state.leadName).toBe('typed')
    })

    it('does not carry an edit across a change of view in a reused element', () => {
        const el = edited({
            state: { leadName: 'stale' },
            _lastViewKey: 'BookingViewModel',
            component: serverSide('Processes'),
        })
        el.willUpdate(new Map<string, any>([
            ['state', { leadName: 'typed in the outgoing view' }],
            ['component', serverSide('Processes')],
        ]) as any)
        expect(el.state.leadName).toBe('stale')
        expect(el._locallyEdited.size).toBe(0)
    })
})

/**
 * An island's own State answer against its host's re-render. The walkthrough (events lab): a
 * listener island answered `new State(this)` ("heard from A"), its host page answered a moment
 * later with a state of its own, re-rendered, and re-bound the island's `.state` from the copy it
 * had rendered it with — the island snapped back to "heard nothing", depending on which answer
 * arrived first.
 */
describe('an island keeps what its own server said when its host re-renders', () => {

    it('restores the keys of a state-only answer over the host re-bind', () => {
        const el = componentElement({ component: serverSide('FilteredListener'), state: { times: 0, last: 'nothing' } })
        el.applyFragment({ targetComponentId: 'target', action: UIFragmentAction.Replace,
            state: { times: 1, last: 'from A' } } as unknown as UIFragment)
        expect(el._serverSaid.has('last')).toBe(true)
        // the host re-renders: Lit assigns the host's stale copy, then willUpdate runs
        const probe = withProto({
            _lastViewKey: 'FilteredListener',
            component: el.component,
            _lastOwnState: el._lastOwnState,
            _serverSaid: el._serverSaid,
            state: { times: 0, last: 'nothing', hostField: 'ping from A' },
        })
        probe.willUpdate(new Map([['state', el.state]]) as any)
        expect(probe.state).toEqual({ times: 1, last: 'from A', hostField: 'ping from A' })
    })

    it('lets the host hand a NEW component (re-rendered with `this`) start from its own state', () => {
        const probe = withProto({
            _lastViewKey: 'FilteredListener',
            component: serverSide('FilteredListener'),
            _lastOwnState: { times: 1, last: 'from A' },
            _serverSaid: new Set(['times', 'last']),
            state: { times: 0, last: 'nothing' },
        })
        probe.willUpdate(new Map<string, any>([['state', { times: 1, last: 'from A' }], ['component', serverSide('FilteredListener')]]) as any)
        expect(probe.state).toEqual({ times: 0, last: 'nothing' })
    })
})

describe('an answer that comes when the user has gone on editing', () => {
    const editing = (state: Record<string, any>, edited: string[], over: Record<string, any> = {}) =>
        componentElement({ component: serverSide('Page'), state, _lastOwnState: state, _locallyEdited: new Set(edited), ...over })
    const answer = (el: object, sent: object, state: Record<string, any>, component?: ServerSideComponent): UIFragment =>
        carrying({ targetComponentId: 'target', action: UIFragmentAction.Replace, component, state } as unknown as UIFragment,
            sentStates(el, sent, undefined))

    it('does not put back what the request carried over what was typed since', () => {
        const rows = [{ name: 'a', nights: 5 }]
        const el = editing({ rows, title: 'newer' }, ['rows', 'title'])
        // the server writes the same rows its own way: another order, a number as text, what is empty
        el.applyFragment(answer(el, { rows: [{ name: 'a', nights: 2, note: null }], title: 'sent' },
            { rows: [{ nights: '2', name: 'a', note: '', _rowNumber: 0 }], title: 'sent', _selected: 0 }))
        expect(el.state).toEqual({ rows, title: 'newer', _selected: 0 })
        expect(el._lastOwnState).toEqual(el.state)
        expect([...el._locallyEdited].sort()).toEqual(['rows', 'title'])
        expect([...el._serverSaid]).toEqual(['_selected'])
    })

    it('takes a value the server did change, and one nobody has edited since', () => {
        const el = editing({ total: 'typed', code: 'x', city: 'old' }, ['total', 'code'])
        el.applyFragment(answer(el, { total: 'sent', code: 'x' }, { total: 'worked out', code: 'x', city: 'new' }))
        expect(el.state).toEqual({ total: 'worked out', code: 'x', city: 'new' })
        expect([...el._locallyEdited]).toEqual([])
    })

    it('keeps it also when the whole view comes again, and gives it up to another view', () => {
        const again = { ...serverSide('Page'), initialData: { title: 'sent', other: 1 } } as ServerSideComponent
        const el = editing({ title: 'newer', other: 2 }, ['title', 'other'])
        el.applyFragment(answer(el, { title: 'sent', other: 2 }, { title: 'sent', other: 1 }, again))
        expect(el.state).toEqual({ title: 'newer', other: 1 })
        expect([...el._locallyEdited]).toEqual(['title'])
        expect((el as any)._lastSeed).toBe(again.initialData)
        const left = editing({ title: 'newer' }, ['title'])
        left.applyFragment(answer(left, { title: 'sent' }, { title: 'sent' }, serverSide('Another')))
        expect(left.state).toEqual({ title: 'sent' })
    })

    it('empties the editor of a new row for the next one: what the form that has the list sent is not the editor\'s', () => {
        const row = { concept: 'Breakfast', name: 'typed', qty: 2 }
        const editor = editing(row, ['concept', 'name', 'qty'])
        const holder = { state: { name: '', extras: [], extras_rowClass: 'Line' } }
        const sent = sentStates(holder, holder.state, { initiatorState: heldBy(editor, row) })
        const fragment = { targetComponentId: 'target', action: UIFragmentAction.Replace, component: serverSide('Page'), state: { concept: '', name: '', qty: 0 } }
        editor.applyFragment(carrying(fragment as unknown as UIFragment, sent))
        expect(editor.state).toEqual({ concept: '', name: '', qty: 0 })
        expect([...editor._locallyEdited]).toEqual([])
    })

    it('shows the row that is opened over what was typed in the one before, though the form has a field called the same', () => {
        const editor = editing({ concept: 'typed', name: 'typed' }, ['concept', 'name'])
        const sent = sentStates({ }, { name: 'Same' }, { _rowNumber: 1 })
        const fragment = { targetComponentId: 'target', action: UIFragmentAction.Replace, component: serverSide('Page'), state: { concept: '', name: 'Same' } }
        editor.applyFragment(carrying(fragment as unknown as UIFragment, sent))
        expect(editor.state).toEqual({ concept: '', name: 'Same' })
    })

    it('keeps in a form what was typed since its button sent it through the page that has it', () => {
        const state = { title: 'sent', note: '' }
        const form = editing(state, ['title', 'note'])
        const sent = sentStates({ state: { page: 1 } }, state, { initiatorState: heldBy(form, state) })
        form.state = { title: 'newer', note: 'typed' }
        const fragment = { targetComponentId: 'target', action: UIFragmentAction.Replace, state: { title: 'sent', note: null } }
        form.applyFragment(carrying(fragment as unknown as UIFragment, sent))
        expect(form.state).toEqual({ title: 'newer', note: 'typed' })
    })
})
