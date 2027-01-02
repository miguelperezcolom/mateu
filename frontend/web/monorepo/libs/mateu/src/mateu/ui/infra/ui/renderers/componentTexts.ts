import type ClientSideComponent from '@mateu/shared/apiClients/dtos/ClientSideComponent'
import { interpolate, InterpolationContext } from '@infra/ui/interpolation.ts'
import { componentWithTexts } from '@infra/ui/componentTextProps.ts'
import { ComponentData, ComponentState } from '@infra/ui/renderers/types.ts'

/** The component with the `${…}` of its metadata's texts resolved (componentTextProps.ts). */
export const withInterpolatedTexts = (component: ClientSideComponent, state: ComponentState,
    data: ComponentData, appState: ComponentState, appData: ComponentData): ClientSideComponent => {
    const extra: InterpolationContext = { appState: appState ?? {}, appData: appData ?? {} }
    return componentWithTexts(component, (s) => interpolate(s, state, data, extra))
}
