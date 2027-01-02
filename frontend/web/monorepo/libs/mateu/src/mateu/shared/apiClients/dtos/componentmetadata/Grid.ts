import ComponentMetadata from "@mateu/shared/apiClients/dtos/ComponentMetadata";
import { Page } from "@mateu/shared/apiClients/dtos/Page";
import ClientSideComponent from "@mateu/shared/apiClients/dtos/ClientSideComponent";

export default interface Grid extends ComponentMetadata {

    content: ClientSideComponent[]
    page: Page
    tree: boolean
    /** A tree whose branches start open. */
    expanded?: boolean
    // look flags (Lumo grid variants in the Vaadin renderer)
    wrapCellContent?: boolean
    compact?: boolean
    noBorder?: boolean
    noRowBorder?: boolean
    columnBorders?: boolean
    rowStripes?: boolean

}