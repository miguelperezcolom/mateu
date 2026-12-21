# grid-field-in-place

Pins where the rows of a list are edited when the app declares nothing about it. A row with one to five fields to fill in, all of them plain (text, number, boolean, date, a fixed choice), is edited in the grid itself: the field says `inlineEditing`, its columns are `editable` with an `editorType`, and there is no "Edit" column. A longer row (`parties`, six fields) keeps a form of its own, opened from the trailing "Edit" button.

Hidden fields are not columns and read-only ones are not editable; neither counts towards the five.

The row's constraints travel in the field's `rowValidations` attribute: the same `{fieldId, condition, message}` entries a form sends in `validations`, with `state` being the ROW. A renderer evaluates them per cell (`conformance/client/grid-rows.json`), skipping the rows the user added and left empty; the server checks them again and drops those rows. Not pinned here: each server's suite covers that leg.

A declaration always wins over the rule: `@InlineEditing`, `@DetailFormCustomisation` / `@MasterDetail` (`grid-field-detail`) and `@OnRowSelected` (`grid-field`).
