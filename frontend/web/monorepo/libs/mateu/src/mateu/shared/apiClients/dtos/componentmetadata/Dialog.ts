import ComponentMetadata from "@mateu/shared/apiClients/dtos/ComponentMetadata";
import Component from "@mateu/shared/apiClients/dtos/Component";
import {ComponentState} from "@infra/ui/renderers/types.ts";

export default interface Dialog extends ComponentMetadata {

    id: string
    headerTitle: string
    header: Component
    content: Component
    footer: Component
    noPadding: boolean
    modeless: boolean
    top: string
    left: string
    right: string
    draggable: boolean
    width: string
    height: string
    resizable: boolean
    closeButtonOnHeader: boolean
    initialData: ComponentState
    /** The overlay edits a copy of the host's state under this key prefix (`prices-roomRates`):
     *  its footer's `bound-apply` / `bound-cancel` are handled on the client (boundOverlay.ts). */
    boundStatePath?: string

}