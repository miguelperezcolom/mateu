/**
 * A button drawn with a form field (`@FieldAction`). Pressing it runs `actionId` on the view that
 * owns the field, with `_fieldId` and `_value` (the value the field holds right now) as parameters.
 */
export default interface FieldAction {

    actionId: string
    label: string
    /** The button's icon (`vaadin:eye`…); absent when it has none. */
    icon?: string | undefined

}
