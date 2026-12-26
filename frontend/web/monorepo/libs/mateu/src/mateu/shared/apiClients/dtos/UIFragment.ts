import Component from "@mateu/shared/apiClients/dtos/Component";
import { UIFragmentAction } from "@mateu/shared/apiClients/dtos/UIFragmentAction";

export default interface UIFragment {
    targetComponentId: string | undefined
    component: Component | undefined
    data: Record<string, unknown> | undefined
    state: Record<string, unknown> | undefined
    action: UIFragmentAction | undefined
    containerId: string | undefined
    /**
     * On the answer to an action (3.5, A19; only when the view has a part that loads later): `true` when the
     * state is the object the request was bound to and its identity didn't change; `false` when it is another
     * object or its identity changed; absent when the server can't be sure.
     */
    sameRecord?: boolean
}