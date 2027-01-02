import ComponentMetadata from "@mateu/shared/apiClients/dtos/ComponentMetadata";

export default interface Chart extends ComponentMetadata {

    chartType: string
    chartData: unknown
    chartOptions: unknown
    /** runs when a point, a bar or a slice is pressed (`_label`, `_dataset`, `_index`, `_value`) */
    actionId?: string

}