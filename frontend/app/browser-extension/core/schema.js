// What Mateu's own schema (schema/wire.json, a copy of backend/shared/uidl/wire-schema.json) says of a value. Pure.

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

/** {type, options, description} of the value at `path` inside `json`, a component of the wire; undefined when it does not say. */
export function aboutValue(schema, json, path) {
  const defs = schema?.$defs
  if (!defs) return undefined
  // a definition, or the one of several the value says it is with its `type`
  const resolve = (node, value) => {
    for (let n = 0; node && n < 8; n++) {
      if (node.$ref) node = defs[node.$ref.split('/').pop()]
      else if (node.oneOf) node = node.oneOf.map((o) => resolve(o)).find((o) => o?.properties?.type?.const !== undefined && o.properties.type.const === value?.type)
      else return node
    }
    return node
  }
  let node = resolve({ $ref: '#/$defs/ComponentDto' }, json)
  let value = json
  for (const key of path) {
    value = value?.[key]
    const next = Array.isArray(node?.items) || node?.type !== 'array' ? node?.properties?.[key] ?? (isObject(node?.additionalProperties) ? node.additionalProperties : undefined) : node.items
    if (!next) return undefined
    const found = resolve(next, value)
    node = found && next.description && !found.description ? { ...found, description: next.description } : found
  }
  if (!node?.type && !node?.enum) return undefined
  return { type: node.type, options: node.enum ?? (node.type === 'boolean' ? [true, false] : undefined), description: node.description }
}

const NAMES = { string: 'a text', integer: 'a whole number', number: 'a number', boolean: 'true or false', array: 'a list: [ … ]', object: 'an object: { … }' }
const FITS = {
  string: (v) => typeof v === 'string', integer: Number.isInteger, number: (v) => typeof v === 'number', boolean: (v) => typeof v === 'boolean',
  array: Array.isArray, object: isObject,
}

/** What was typed, as the kind of value the schema says, or else the kind it takes the place of. */
export function readValue(typed, old, about) {
  const type = about?.type ?? (typeof old === 'string' ? 'string' : undefined)
  if (type === 'string') return typed === 'null' && old === null ? { value: null } : { value: typed }
  let value
  try { value = JSON.parse(typed) } catch {
    if (!type && (old === null || old === undefined)) return { value: typed }
    return { error: `Write ${NAMES[type ?? typeof old] ?? 'JSON'}` }
  }
  return value !== null && FITS[type] && !FITS[type](value) ? { error: `Write ${NAMES[type]}` } : { value }
}
