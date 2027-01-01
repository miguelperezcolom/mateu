import ComponentMetadata from "@mateu/shared/apiClients/dtos/ComponentMetadata";

export enum SplitLayoutOrientation {
    horizontal = "horizontal",
    vertical = "vertical"
}

export enum SplitLayoutVariant {
    small = "small",
    minimal = "minimal"
}

export default interface SplitLayout extends ComponentMetadata {

    orientation: SplitLayoutOrientation | undefined
    variant: SplitLayoutVariant | undefined
    fullWidth: boolean
    /** The width the master starts with, `18rem`. */
    masterWidth?: string
    /** What the master is. With it, where there is no room for both it folds behind a button with this name. */
    masterLabel?: string

}
