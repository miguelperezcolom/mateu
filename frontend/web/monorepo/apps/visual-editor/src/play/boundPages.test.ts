import { describe, expect, it } from 'vitest'
import { mateuApiClient } from '@infra/http/AxiosMateuApiClient.ts'
import { buildPlayManifest } from '../model/playManifest'
import { boundPageAt, drawnAsEdited, playBoundPages, takeBoundPages } from './boundPages'

const files = [
    { path: 'routes.yaml', content: 'type: Routes\nroutes:\n  - {route: orders/new, layout: plain.yaml, viewModel: acme.New}\n  - {route: "orders/:id", layout: order.yaml, viewModel: acme.Order}\n  - {route: about, layout: plain.yaml}\n  - {route: list, viewModel: acme.List}\n' },
    { path: 'order.yaml', content: 'type: VerticalLayout\ntriggers:\n  - {type: OnLoadTrigger, actionId: refresh}\nactions:\n  - {id: refresh, steps: []}\ncontent:\n  - {type: Text, text: Edited}\n' },
    { path: 'plain.yaml', content: 'type: Text\ntext: Plain\n' },
]
const answer = () => ({ fragments: [{ state: { id: 7 }, component: { type: 'ServerSide', serverSideType: 'acme.Order', actions: [{ id: 'save' }, { id: 'refresh', old: true }], triggers: [], children: [{ metadata: { text: 'Deployed' } }] } }] })

describe('playing a page with its view model', () => {
    it('leaves the app to answer those screens, and only those', () => {
        const manifest = buildPlayManifest(files, '', true)
        const pages = takeBoundPages(manifest)
        expect(pages.map((p) => p.route)).toEqual(['orders/new', 'orders/:id'])
        expect(manifest.routes.routes.map((r) => !!r.definition)).toEqual([false, false, true, false])
        expect(boundPageAt(pages, '/orders/new')?.route).toBe('orders/new')
        expect(boundPageAt(pages, 'orders/7?tab=1')?.route).toBe('orders/:id')
        expect(boundPageAt(pages, 'orders')).toBeUndefined()
    })

    it('draws the page as edited over the class, the data and the actions of the app', () => {
        const page = boundPageAt(takeBoundPages(buildPlayManifest(files, '', true)), 'orders/7')!
        const { state, component } = drawnAsEdited(answer(), page, 'orders/7').fragments[0]
        expect(state).toEqual({ id: 7 })
        expect(component.serverSideType).toBe('acme.Order')
        expect(JSON.stringify(component.children)).toContain('Edited')
        expect(JSON.stringify(component.children)).not.toContain('Deployed')
        expect(component.actions.map((a: any) => [a.id, a.old])).toEqual([['refresh', undefined], ['save', undefined]])
        expect(component.triggers).toHaveLength(1)
    })

    it('steps aside when Play closes', async () => {
        const client = mateuApiClient as any
        const real = client.runAction
        client.runAction = async () => answer()
        const mine = client.runAction
        const stop = playBoundPages(() => takeBoundPages(buildPlayManifest(files, '', true)))
        expect(JSON.stringify(await client.runAction('', '/orders/7', '', '', 'x'))).toContain('Edited')
        expect(JSON.stringify(await client.runAction('', '/orders/7', '', 'save', 'x'))).toContain('Deployed')
        stop()
        expect(client.runAction).toBe(mine)
        delete client.runAction
        expect(client.runAction).toBe(real)
    })
})
