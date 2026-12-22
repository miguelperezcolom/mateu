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

/** What the root's server side carries (its initial data and the fragment's state): a crud
 *  mediator names there the inner route a deep link asked for (`_route: "/s03"`). */
export function rootStateOf(result: unknown): Dict {
  const fragments = ((result as Dict)?.['fragments'] as Dict[] | undefined) ?? []
  const typeOf = (c: unknown) => ((c as Dict | null)?.['metadata'] as Dict | undefined)?.['type']
  const frag = fragments.find((f) => typeOf(f?.['component']) === 'App')
    ?? fragments.find((f) => typeOf((((f?.['component'] as Dict | undefined)?.['children'] as unknown[] | undefined) ?? [])[0]) === 'App')
  if (!frag) return {}
  const initial = ((frag['component'] as Dict | undefined)?.['initialData'] as Dict | undefined) ?? {}
  const state = frag['state'] && typeof frag['state'] === 'object' ? (frag['state'] as Dict) : {}
  return { ...initial, ...state }
}
