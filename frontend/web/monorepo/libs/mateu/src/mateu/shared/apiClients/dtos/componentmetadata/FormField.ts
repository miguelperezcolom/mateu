import Button from "@mateu/shared/apiClients/dtos/componentmetadata/Button";
import Validation from "./Validation";
import Badge from "./Badge";
import Option from "@mateu/shared/apiClients/dtos/componentmetadata/Option";
import ComponentMetadata from "@mateu/shared/apiClients/dtos/ComponentMetadata";
import ClientSideComponent from "@mateu/shared/apiClients/dtos/ClientSideComponent.ts";
import RemoteCoordinates from "@mateu/shared/apiClients/dtos/componentmetadata/RemoteCoordinates.ts";
import RestDataSource from "@mateu/shared/apiClients/dtos/componentmetadata/RestDataSource.ts";
import NavLink from "@mateu/shared/apiClients/dtos/componentmetadata/NavLink.ts";
import FieldAction from "@mateu/shared/apiClients/dtos/componentmetadata/FieldAction.ts";

export default interface FormField extends ComponentMetadata {

    fieldId: string
    dataType: string
    stereotype: string
    observed?: boolean | undefined
    wantsFocus?: boolean | undefined
    label: string | undefined
    placeholder?: string | undefined
    /** The HTML autocomplete token naming the input's purpose (WCAG 1.3.5): `email`, `given-name`… */
    autocomplete?: string | undefined
    cssClasses?: string | undefined
    description?: string | undefined
    badges?: Badge[] | undefined
    validations?: Validation[] | undefined
    colspan?: number | undefined
    rightAligned?: boolean | undefined
    bold?: boolean | undefined
    initialValue?: unknown
    options?: Option[] | undefined
    remoteCoordinates: RemoteCoordinates | undefined
    optionsSource?: RestDataSource | undefined
    charLimit?: string
    required: boolean
    disabled: boolean
    readOnly: boolean
    style?: string | undefined
    columns: ClientSideComponent[]
    createForm: ClientSideComponent
    editor: ClientSideComponent
    onItemSelectionActionId: string | undefined
    rowSelectionShortcut: string | undefined
    inlineEditing: boolean
    formPosition: string
    formStyle: string
    formTheme: string
    formColumns: number
    sliderMin: number
    sliderMax: number
    stepButtonsVisible: boolean
    step: number
    min?: number | undefined
    max?: number | undefined
    itemIdPath: string | undefined
    detailPath: string
    useButtonForDetail: boolean
    minHeightWhenDetailVisible: string
    optionsColumns: number
    mainFilter?: boolean
    treeLeavesOnly?: boolean
    /** A combobox whose options are suggestions: what is typed is a value too (`@AllowCustomValue`). */
    allowCustomValue?: boolean
    /** An editable list whose rows are all there are (`@NotCreatable`): nothing adds one. */
    rowsNotCreatable?: boolean
    /** An editable list whose rows stay (`@NotDeletable`): no remove button. */
    rowsNotDeletable?: boolean
    multiline?: boolean
    propertyRow?: boolean
    /** A field of a `@Section(dense = true)` section: read-only, drawn as a PROPERTY CELL — the
     * label above the value, the value as plain text, no input chrome. */
    propertyCell?: boolean
    /** A grid field's BULK BAR: the actions on its selected rows (`<fieldId>_selected_items`),
     * drawn above the grid while some rows are selected. Its presence turns row selection on. */
    bulkActions?: Button[] | undefined
    link?: NavLink | undefined
    /** The field's own action buttons (`@FieldAction`), drawn after its control. */
    fieldActions?: FieldAction[] | undefined
    /** A status field's tones (value → success | warning | danger | info | neutral): a read-only
     * `@Status` field's badge is painted in the tone it declares for the value. */
    tones?: Record<string, string> | null

}
