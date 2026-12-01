/**
 * The shapes the web's offline choke point (offlineHook.ts) and its controller share — types only,
 * so the controller (also used by the React renderers) never reaches the Vaadin client's wiring.
 */
import type UIIncrement from '@mateu/shared/apiClients/dtos/UIIncrement'

/** What the session needs of a request (the phone's `OfflineRequest`). */
export interface OfflineCall {
    route: string
    consumedRoute: string
    actionId: string
    serverSideType: string | null
    initiatorComponentId: string
    componentState: Record<string, unknown>
    parameters: Record<string, unknown>
}

export interface OfflineAnswerer {
    covers(call: OfflineCall): boolean
    /** the connection is known to be down: covered requests are answered here at once */
    offlineNow(): boolean
    observe(call: OfflineCall, increment: UIIncrement): Promise<UIIncrement>
    answer(call: OfflineCall): Promise<UIIncrement | null>
}
