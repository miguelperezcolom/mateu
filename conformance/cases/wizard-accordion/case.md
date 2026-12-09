# wizard-accordion

Pins `@WizardLayout(ACCORDION)` (.NET `[WizardLayout("accordion")]`, Python
`@wizard_layout("accordion")`) on the sign-up wizard's SECOND step (`request.json`: `next` from
the first step with its email filled in): one `AccordionPanel` per step — Account collapsed with
its form read-only, Plan open (`active`) and editable, Done `disabled` with an empty body (an
upcoming step renders no form, so its blank fields never reach the state) — under the progress
bar and above the navigation bar.

Like `wizard-step-2`, the wizard's `actions` and its `initialData`/`state` are left out on every
side (the mediator protocol).
