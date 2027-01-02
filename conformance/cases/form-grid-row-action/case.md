# form-grid-row-action

A form's own list (`List<Charge>`) whose row has a `ColumnAction`: the form advertises `action-on-row-*`, as a listing does, so the button `move` of a row runs the form's `move(charge)` with that row. Before this case the button was drawn and a click did nothing.
