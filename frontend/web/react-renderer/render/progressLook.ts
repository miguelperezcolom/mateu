/**
 * How a ProgressBar of the wire looks. Plain TypeScript: tested without a DOM.
 */
type Meta = Record<string, unknown>

/** The text a bar shows, also while it is indeterminate ('' = none). */
export const progressText = (m: Meta): string => String(m['text'] ?? '')

const TONES: Record<string, string> = { success: 'success', error: 'danger', danger: 'danger', warning: 'attention', contrast: 'neutral' }

/** Its colour, as the kits' ProgressBar takes it (`<role>.emphasis`); the accent without a theme. */
export const progressBg = (theme: unknown): string => `${TONES[String(theme ?? '').toLowerCase()] ?? 'accent'}.emphasis`

/** A kit's ProgressBar `bg` as the contract's colour token. */
export const bgToken = (bg: string): string => {
  const [role, strength = 'emphasis'] = bg.split('.')
  return `var(--bgColor-${role}-${strength})`
}

/** A kit's ProgressBar `bg` as a UI5 value state. */
export const bgValueState = (bg: string | undefined): 'None' | 'Positive' | 'Critical' | 'Negative' =>
  ({ success: 'Positive', attention: 'Critical', danger: 'Negative' } as const)[(bg ?? '').split('.')[0] as 'success'] ?? 'None' // i18n-ok: UI5 value states
