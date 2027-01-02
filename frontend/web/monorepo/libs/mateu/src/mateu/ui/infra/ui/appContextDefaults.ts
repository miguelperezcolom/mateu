export interface DefaultableSelector {
    fieldName: string
    options?: { value: unknown, label?: string }[] | null
    defaultValue?: unknown
}

/** The selectors with a default and nothing picked, each with the value it takes and that option's label. */
export const appContextDefaultsOf = (selectors: DefaultableSelector[] | undefined | null, picked: Record<string, unknown>) =>
    (selectors ?? []).flatMap(({ fieldName, options, defaultValue }) => {
        if (defaultValue === undefined || defaultValue === null || defaultValue === '') return []
        if (picked[fieldName] !== undefined && picked[fieldName] !== '') return []
        return [{ fieldName, value: defaultValue, label: options?.find(o => String(o.value) === String(defaultValue))?.label }]
    })
