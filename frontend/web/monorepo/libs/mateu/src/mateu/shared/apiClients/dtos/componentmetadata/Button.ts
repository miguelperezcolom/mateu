import ComponentMetadata from "@mateu/shared/apiClients/dtos/ComponentMetadata";
import { ButtonColor } from "@mateu/shared/apiClients/dtos/componentmetadata/ButtonColor";
import { ButtonStyle } from "@mateu/shared/apiClients/dtos/componentmetadata/ButtonStyle";
import { ButtonSize } from "@mateu/shared/apiClients/dtos/componentmetadata/ButtonSize";

export default interface Button extends ComponentMetadata {

    id: string
    label: string
    iconOnLeft: string
    iconOnRight: string
    image: string
    actionId: string
    shortcut: string
    autofocus: boolean
    disabled: boolean
    color: ButtonColor
    buttonStyle: ButtonStyle
    size: ButtonSize
    /** A semantic colour (wire ButtonVariantDto): danger, warning or error. */
    variant?: 'danger' | 'warning' | 'error'
    parameters: Record<string, unknown>
    separatorBefore: boolean
    children: Button[]

    /** A route this button NAVIGATES to on the client (from a RouteLink actionable), instead of
     * running a server action — the button form of a menu link. `${state.x}` is interpolated against
     * the page state at click time. Null on a plain action button. */
    route?: string

    /** The action needs selected listing rows (a bulk @ListToolbarButton): the renderer disables
     * the button while nothing is selected. Carried by the button so no renderer has to find the
     * advertised action by id. */
    rowsSelectedRequired?: boolean

    /** A SPLIT button: this button runs its own action (or follows its route) and an adjacent ▾
     * opens its `children`. Without it, a Button with `children` is a dropdown whose trigger only
     * opens the menu (a ButtonGroup with no primary). */
    split?: boolean

    /** The heading of the section this item belongs to inside its menu (consecutive siblings
     * sharing it form one section, drawn under the heading, separated from the rest). */
    section?: string

    /** Expression (scope: state, data, appState, appData, selection, selectionCount): falsy →
     * the item is disabled. The server re-checks it before running the action. */
    enabledWhen?: string

    /** Expression, same scope: falsy → the item is not drawn. */
    visibleWhen?: string

    /** Why the item is disabled (`${…}` interpolated): its tooltip and accessible description. */
    disabledReason?: string

    /** A question (`${…}` interpolated) the user confirms before the action is sent. */
    confirm?: string

}
