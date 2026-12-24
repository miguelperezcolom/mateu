import { pageActions } from './pageActions'
import { describe, it, expect } from 'vitest'
import { parse } from 'yaml'
import { pageActionIds, actionSteps, setActionSteps, addFlowAction, removeAction, stepParam, typeLocked, waitingNote } from './flowEditor'
import { parsePage, serializePage } from './pageModel'

const page = (yaml: string) => parsePage(yaml)

describe('flowEditor', () => {
    const src = `layout:
  type: VerticalLayout
  content:
    - type: Button
      label: Save and close
      actionId: saveAndClose
actions:
  - id: saveAndClose
    steps:
      - type: MarkClean
      - type: Navigate
        route: /orders
  - id: ping
    restAction:
      source:
        url: https://x/api
        method: POST
`

    it('reads page action ids and an action flow', () => {
        const doc = page(src)
        expect(pageActionIds(doc)).toEqual(['saveAndClose', 'ping'])
        expect(actionSteps(doc, 'saveAndClose')).toEqual([
            { type: 'MarkClean', route: undefined, event: undefined, actionId: undefined, extra: {} },
            { type: 'Navigate', route: '/orders', event: undefined, actionId: undefined, extra: {} },
        ])
        expect(actionSteps(doc, 'ping')).toEqual([]) // restAction action carries no flow
    })

    it('sets steps (round-trips) and keeps a restAction sibling intact', () => {
        let doc = page(src)
        doc = setActionSteps(doc, 'saveAndClose', [
            { type: 'RunAction', actionId: 'persist', extra: {} },
            { type: 'CloseOverlay', event: 'saved', extra: {} },
        ])
        const out = parse(serializePage(doc))
        expect(out.actions[0]).toEqual({ id: 'saveAndClose', steps: [{ type: 'RunAction', actionId: 'persist' }, { type: 'CloseOverlay', event: 'saved' }] })
        // the RunAction stub action is untouched
        expect(out.actions[1].restAction.source.method).toBe('POST')
    })

    it('adds a new flow action, and emptying a flow drops the steps key', () => {
        let doc = page('type: VerticalLayout\ncontent: []\n')
        doc = addFlowAction(doc, 'go')
        expect(pageActionIds(doc)).toEqual(['go'])
        doc = setActionSteps(doc, 'go', [{ type: 'MarkDirty', extra: {} }])
        expect((pageActions(doc) as any)[0].steps).toHaveLength(1)
        doc = setActionSteps(doc, 'go', [])
        expect((pageActions(doc) as any)[0].steps).toBeUndefined()
    })

    it('removes an action (clearing the actions key when last)', () => {
        let doc = addFlowAction(page('type: VerticalLayout\ncontent: []\n'), 'only')
        doc = removeAction(doc, 'only')
        expect(pageActions(doc)).toEqual([])
    })

    it('maps each verb to its param field', () => {
        expect(stepParam('Navigate')).toEqual({ key: 'route', label: 'route' })
        expect(stepParam('RunAction')?.key).toBe('actionId')
        expect(stepParam('Emit')?.key).toBe('event')
        expect(stepParam('MarkClean')).toBeNull()
    })
})

describe('flowEditor: steps that wait (3.4)', () => {
    const src = `actions:
  - id: saveAndGo
    steps:
      - type: RunAction
        actionId: save
        onSuccess:
          - type: Navigate
            route: /orders/\${state.id}
            when: state.pendingLines == 0
        onError:
          - type: Emit
            event: saveFailed
      - type: Emit
        event: done
        when: state.total > 0
`

    it('says what a step carries beyond its verb, read-only', () => {
        const steps = actionSteps(parsePage(src), 'saveAndGo')
        expect(waitingNote(steps[0])).toBe('on success: 1 step · on error: 1 step (edit in the YAML)')
        expect(waitingNote(steps[1])).toBe('only when state.total > 0 (edit in the YAML)')
        expect(typeLocked(steps[0])).toBe(true)
        expect(typeLocked(steps[1])).toBe(false)
        expect(waitingNote({ type: 'MarkClean', extra: {} })).toBeNull()
    })

    it('an edit elsewhere in the flow writes the branches and conditions back exactly as they were', () => {
        let doc = parsePage(src)
        const steps = actionSteps(doc, 'saveAndGo')
        doc = setActionSteps(doc, 'saveAndGo', [{ ...steps[0], actionId: 'saveDraft' }, steps[1], { type: 'MarkClean', extra: {} }])
        const written = parse(serializePage(doc)).actions[0].steps
        const before = parse(src).actions[0].steps
        expect(written[0]).toEqual({ ...before[0], actionId: 'saveDraft' })
        expect(written[1]).toEqual(before[1])
        expect(written[2]).toEqual({ type: 'MarkClean' })
    })
})

describe('flowEditor: steps the editor does not know', () => {
    const src = `actions:
  - id: go
    steps:
      - {type: Notify, route: a, event: b, actionId: c, level: info}
      - {route: no-type}
      - {type: Navigate, route: orders, event: odd}
      - refresh
      - type: MarkClean
`

    it('an edit of one step leaves every other as it was written', () => {
        let doc = parsePage(src)
        const steps = actionSteps(doc, 'go')
        doc = setActionSteps(doc, 'go', [...steps.slice(0, 4), { type: 'Emit', event: 'done', extra: {} }])
        const written = parse(serializePage(doc)).actions[0].steps
        expect(written.slice(0, 4)).toEqual(parse(src).actions[0].steps.slice(0, 4))
        expect(written[4]).toEqual({ type: 'Emit', event: 'done' })
    })

    it('giving a step without a type a verb takes the param it already had', () => {
        let doc = parsePage(src)
        const steps = actionSteps(doc, 'go')
        doc = setActionSteps(doc, 'go', [{ ...steps[1], type: 'Navigate' }, { ...steps[2], type: 'Emit', event: 'new' }])
        expect(parse(serializePage(doc)).actions[0].steps).toEqual([{ type: 'Navigate', route: 'no-type' }, { type: 'Emit', event: 'new' }])
    })
})
