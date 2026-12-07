/**
 * Whether a field is drawn as a TEXTAREA (several lines) rather than a one-line text input.
 *
 * The declared `textarea` stereotype, or a field that says it is `multiline` (`@Multiline`,
 * `multiline: true` in YAML/fluent) and names no other widget — a text field silently turns the
 * line breaks the user types into spaces. The servers also answer `stereotype: "textarea"` for
 * `@Multiline` since 3.0.x; this keeps older servers and fluent/YAML fields that only set the flag
 * right. A read-only (plain text) multiline value is not a textarea: it wraps.
 */
export function rendersAsTextarea(field: { stereotype?: string | null, multiline?: boolean | null } | null | undefined): boolean {
    if (!field) return false
    if (field.stereotype === 'textarea') return true
    return field.multiline === true && (!field.stereotype || field.stereotype === 'regular')
}
