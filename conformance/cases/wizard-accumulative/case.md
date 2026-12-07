# wizard-accumulative

Pins `@WizardLayout(ACCUMULATIVE)` (.NET `[WizardLayout("accumulative")]`, Python
`@wizard_layout("accumulative")`) on the sign-up wizard's SECOND step (`request.json`: `next` from
the first step with its email filled in): the `wizard-step-2` screen with a "Previous answers"
card above the plan step's form — the completed step's title (h5) and one "label: value" row per
answer the user filled in.

Like `wizard-step-2`, the wizard's `actions` and its `initialData`/`state` are left out on every
side (the mediator protocol).
