export default interface UICommand {
    type: string
    data: unknown
    targetComponentId: string
    /** Client side: a NavigateTo that answers the load of the page in the address bar (redirectOfLoad.ts). */
    redirect?: boolean
}