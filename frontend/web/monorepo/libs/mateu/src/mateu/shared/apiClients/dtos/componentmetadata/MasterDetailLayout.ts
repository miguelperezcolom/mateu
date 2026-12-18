import ComponentMetadata from "@mateu/shared/apiClients/dtos/ComponentMetadata";
import { SplitLayoutOrientation, SplitLayoutVariant } from "@mateu/shared/apiClients/dtos/componentmetadata/SplitLayout";

/** A master (first child) and its detail (second child): beside it, or BELOW it when vertical. */
export default interface MasterDetailLayout extends ComponentMetadata {

    orientation?: SplitLayoutOrientation

    /** The divider's look, as on a SplitLayout; absent = the renderer's default. */
    variant?: SplitLayoutVariant

}
