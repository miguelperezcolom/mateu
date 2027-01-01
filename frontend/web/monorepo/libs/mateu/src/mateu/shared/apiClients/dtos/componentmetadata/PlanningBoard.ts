import ComponentMetadata from "@mateu/shared/apiClients/dtos/ComponentMetadata";
import PlanningResource from "@mateu/shared/apiClients/dtos/componentmetadata/PlanningResource";
import PlanningBlock from "@mateu/shared/apiClients/dtos/componentmetadata/PlanningBlock";

export default interface PlanningBoard extends ComponentMetadata {

    resources?: PlanningResource[]
    blocks?: PlanningBlock[]
    from?: string
    to?: string
    /** The minutes of a column: the board goes by hours, from `dayStart` to `dayEnd` (`06:00`). */
    slotMinutes?: number
    dayStart?: string
    dayEnd?: string
    moveActionId?: string
    selectActionId?: string
    attributeColumns?: string[]
    resizeActionId?: string | null
    openActionId?: string | null
    rangeSelectActionId?: string | null

}
