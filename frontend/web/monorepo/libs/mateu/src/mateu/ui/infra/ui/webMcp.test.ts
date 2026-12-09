import { describe, expect, it } from 'vitest'
import {
    DESCRIBE_TOOL, MAX_NAME, MAX_RESULT, MAX_SCREEN_TOOLS, NAVIGATE_TOOL, actionMetaOf, fieldSchema, fixedTools,
    inputProblem, menuRoutesOf, refusalText, resultText, screenTools, toolNameOf, toolSetKey,
} from './webMcp'

/**
 * WebMCP's tools (design/agent-ui-protocols/webmcp.md) are built from the screen summary: the
 * fixed four and one per action the screen in front offers, with its editable fields as input.
 */

const summary = {
    route: '/orders/7',
    windowTitle: 'Order 7',
    focus: 'page',
    header: { title: 'Order 7' },
    fields: [
        { id: 'customer', label: 'Customer', type: 'string', required: true, value: '' },
        { id: 'qty', label: 'Quantity', type: 'integer', value: 2 },
        { id: 'status', label: 'Status', type: 'string', options: [{ value: 'OPEN', label: 'Open' }, { value: 'DONE', label: 'Done' }] },
        { id: 'code', label: 'Code', type: 'string', readOnly: true, value: 'X' },
    ],
    actions: [
        { id: 'save', label: 'Save', enabled: true },
        { id: 'delete', label: 'Delete', enabled: true },
        { id: 'archive', label: 'Archive', enabled: false },
        { id: 'more', label: 'More', enabled: true, children: [{ id: 'print', label: 'Print', enabled: true }] },
        { id: '/orders', label: 'Back', enabled: true, navigatesTo: '/orders' },
    ],
    listings: [{ id: 'lines', actions: [{ id: 'search', label: 'Search', enabled: true }] }],
}

describe('the fixed tools', () => {
    it('read, set fields and run actions, plus navigate when the app has a menu', () => {
        expect(fixedTools('Shop', []).map(t => t.name)).toEqual([DESCRIBE_TOOL, 'mateu_set_fields', 'mateu_run_action'])
        const tools = fixedTools('Shop', [{ route: '/orders', label: 'Orders' }])
        const nav = tools.find(t => t.name === NAVIGATE_TOOL)!
        expect(nav.inputSchema.properties.route.enum).toEqual(['/orders'])
        expect(tools[0].annotations).toEqual({ readOnlyHint: true, untrustedContentHint: true })
        expect(tools.find(t => t.name === 'mateu_run_action')!.annotations.consequentialHint).toBe(true)
    })

    it('list the navigable menu leaves with their trail', () => {
        expect(menuRoutesOf([
            { label: 'Orders', route: '/orders' },
            { separator: true },
            { label: 'Admin', submenus: [{ label: 'Users', route: '/users' }] },
            { label: 'Docs' },
        ])).toEqual([{ route: '/orders', label: 'Orders' }, { route: '/users', label: 'Admin › Users' }])
    })
})

describe("the screen's own tools", () => {
    it('one per enabled action, children included, bare navigations and groups left out', () => {
        expect(screenTools(summary).map(t => t.name)).toEqual(['action_save', 'action_delete', 'action_print', 'action_search'])
    })

    it('take the editable fields as input, with types, options and what is still required', () => {
        const save = screenTools(summary)[0]
        expect(save.inputSchema).toEqual({
            type: 'object',
            properties: {
                customer: { type: 'string', description: 'Customer' },
                qty: { type: 'integer', description: 'Quantity' },
                status: { type: 'string', enum: ['OPEN', 'DONE'], description: 'Status' },
            },
            required: ['customer'],
        })
        expect(save.call).toEqual({ kind: 'action', actionId: 'save', fieldIds: ['customer', 'qty', 'status'] })
        expect(save.description).toContain('"Save" on the screen "Order 7"')
    })

    it('are consequential unless they are known reads, and say when the user confirms', () => {
        const meta = actionMetaOf([{ component: { actions: [{ id: 'delete', confirmationRequired: true }] } }])
        const tools = screenTools(summary, meta)
        const by = (n: string) => tools.find(t => t.name === n)!
        expect(by('action_save').annotations.consequentialHint).toBe(true)
        expect(by('action_search').annotations.readOnlyHint).toBe(true)
        expect(by('action_delete').description).toContain('asked to confirm')
    })

    it('are the overlay’s when one is open', () => {
        const withDialog = { ...summary, focus: 'overlay', overlay: { title: 'Confirm', fields: [], actions: [{ id: 'ok', label: 'OK', enabled: true }] } }
        expect(screenTools(withDialog).map(t => t.name)).toEqual(['action_ok'])
    })

    it('are capped, with names that stay valid and distinct', () => {
        const many = { fields: [], actions: Array.from({ length: 40 }, (_, i) => ({ id: `a.very/long action id number ${i}`, enabled: true })) }
        const tools = screenTools(many)
        expect(tools).toHaveLength(MAX_SCREEN_TOOLS)
        expect(new Set(tools.map(t => t.name)).size).toBe(MAX_SCREEN_TOOLS)
        tools.forEach(t => {
            expect(t.name.length).toBeLessThanOrEqual(MAX_NAME)
            expect(t.name).toMatch(/^[A-Za-z0-9_-]+$/)
        })
        expect(toolNameOf('save')).toBe('action_save')
    })

    it('change their key only when what the agent sees changes', () => {
        expect(toolSetKey(screenTools(summary))).toBe(toolSetKey(screenTools(JSON.parse(JSON.stringify(summary)))))
        expect(toolSetKey(screenTools(summary))).not.toBe(toolSetKey(screenTools({ ...summary, actions: [] })))
    })

    it('never put control characters from a label in a description', () => {
        const tools = screenTools({ fields: [], actions: [{ id: 'x', label: 'Do\nthis\u2028now', enabled: true }] })
        expect(tools[0].description).not.toMatch(/[\n\u2028]/)
    })
})

describe('field schemas', () => {
    it('map the wire data types', () => {
        expect(fieldSchema({ type: 'money' }).type).toBe('number')
        expect(fieldSchema({ type: 'bool' }).type).toBe('boolean')
        expect(fieldSchema({ type: 'date' })).toEqual({ type: 'string', format: 'date' })
        expect(fieldSchema({ type: 'array', options: [{ value: 'a' }] })).toEqual({ type: 'array', items: { type: 'string', enum: ['a'] } })
    })
})

describe('input and output', () => {
    const schema = screenTools(summary)[0].inputSchema

    it('checks the input, since the browser does not', () => {
        expect(inputProblem(schema, { customer: 'Ada' })).toBeUndefined()
        expect(inputProblem(schema, {})).toBe('"customer" is required.')
        expect(inputProblem(schema, { customer: 'Ada', qty: 1.5 })).toBe('"qty" must be an integer.')
        expect(inputProblem(schema, { customer: 'Ada', status: 'LOST' })).toContain('must be one of')
        expect(inputProblem(schema, { customer: 'Ada', code: 'Y' })).toBe('"code" is not an input of this tool.')
        expect(inputProblem({ type: 'object', properties: {} }, [])).toBe('The input must be an object.')
        expect(inputProblem({ type: 'object', properties: {} }, undefined)).toBeUndefined()
    })

    it('answers the screen, or a short version past the limit', () => {
        expect(resultText({ route: '/a' })).toBe('{"route":"/a"}')
        const big = { route: '/a', focus: 'page', header: { title: 'Big' }, errors: { qty: 'Too many' }, rows: 'x'.repeat(MAX_RESULT) }
        const short = JSON.parse(resultText(big))
        expect(short).toMatchObject({ route: '/a', title: 'Big', errors: { qty: 'Too many' } })
        expect(short.note).toContain(DESCRIBE_TOOL)
        expect(resultText(big, true)).toBe(JSON.stringify(big))
    })

    it('says a refusal the way the server does', () => {
        expect(refusalText('unknownField', 'qty')).toBe('Field "qty" is not on the screen or cannot be edited.')
        expect(refusalText('whatever')).toBe('The UI could not complete the request.')
    })
})
