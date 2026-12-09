type Dict = Record<string, unknown>

/** The App shell of a load (a ServerSide whose first child is it, too), else its first component. */
export function rootOf(result: unknown): unknown {
  const fragments = ((result as Dict)?.['fragments'] as Dict[] | undefined) ?? []
  const typeOf = (c: unknown) => ((c as Dict | null)?.['metadata'] as Dict | undefined)?.['type']
  const frag = fragments.find((f) => typeOf(f?.['component']) === 'App')
    ?? fragments.find((f) => typeOf((((f?.['component'] as Dict | undefined)?.['children'] as unknown[] | undefined) ?? [])[0]) === 'App')
    ?? fragments[0]
  const comp = (frag?.['component'] as Dict | undefined) ?? null
  const child = ((comp?.['children'] as unknown[] | undefined) ?? [])[0]
  return typeOf(child) === 'App' ? child : comp
}
