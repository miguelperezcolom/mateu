import KanbanCard from "@mateu/shared/apiClients/dtos/componentmetadata/KanbanCard";

export default interface KanbanColumn {
    id?: string
    title?: string
    color?: string
    /** How many cards it should hold (work in progress): shown beside how many it has. */
    limit?: number
    cards?: KanbanCard[]
}
