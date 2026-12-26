import React from 'react'
import { Button } from '@kit'
import { fieldActionAccessibleName, fieldActionLabel, fieldActionRun, fieldActionsOf } from '@rn/core/fieldActions'
import { octiconOrGenericOf } from '../catalogue/display/shared'
import type { useController } from '@mr/render/ViewHost'

/**
 * A field's own buttons (`FormFieldDto.fieldActions`, the server's `@FieldAction`), drawn after the
 * field: one small invisible-variant button each, its wire icon as the leading visual. A press runs
 * the action through the React Native core with `_fieldId`, `_value` (what the field holds on
 * screen now) and a click origin naming the button and the field. Shown on a read-only field too;
 * off while the field is disabled.
 */
export function FieldActions({ metadata, fieldId, label, value, disabled, controller, language }: {
  metadata: Record<string, unknown>
  fieldId: string
  label: string
  value: unknown
  disabled: boolean
  controller: ReturnType<typeof useController>
  /** The language a multilingual field shows, asked at the press (`_language`). */
  language?: () => string | undefined
}) {
  const actions = fieldActionsOf(metadata)
  if (actions.length === 0) return null
  return (
    <div className="mateu-field-actions" role="group" aria-label={label}
      style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--base-size-4)', marginTop: 'var(--base-size-4)' }}>
      {actions.map((action) => {
        const Icon = octiconOrGenericOf(action.icon)
        return (
          <Button
            key={action.actionId}
            size="small"
            variant="invisible"
            leadingVisual={Icon ?? undefined}
            disabled={disabled}
            aria-label={fieldActionAccessibleName(action, label)}
            onClick={() => {
              const run = fieldActionRun(action, fieldId, value, language?.())
              void controller.runAction(run.actionId, run.parameters, false, false, run.origin)
            }}
          >
            {fieldActionLabel(action)}
          </Button>
        )
      })}
    </div>
  )
}
