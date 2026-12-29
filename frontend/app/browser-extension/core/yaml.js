// Plain values as YAML text. Pure. Only what a Mateu definition file needs: no anchors, no tags, no comments.

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

// Written bare only when no YAML reader, 1.1 or 1.2, could take it for anything but this text
const PLAIN = /^[\p{L}_$/(][^\p{C}\u2028\u2029]*$/u
const TAKEN = /^(true|false|yes|no|on|off|y|n|null|nan)$/i
const isPlain = (text) => PLAIN.test(text) && !TAKEN.test(text) && !/: |:$| #|\s$|^\S*:\/\/\S*#/.test(text)

const escaped = (text) => JSON.stringify(text).replace(/[\u007f-\u009f\u2028\u2029\ufeff]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))
const quoted = (text) => (/[\p{C}\u2028\u2029]/u.test(text) || /'/.test(text) ? escaped(text) : `'${text}'`)
const keyOf = (key) => (/^[A-Za-z_][\w-]*$/.test(key) && !TAKEN.test(key) ? key : quoted(key))

/** A text of several lines reads better as a block; only when the block gives back exactly the same text. */
const asBlock = (text) => /\n/.test(text) && !/[^\n\P{C}]|[\u2028\u2029]/u.test(text) && !/^[\s]/.test(text) && !/\n\n$/.test(text) && !/[ \t](\n|$)/.test(text)

function scalar(value, indent) {
  if (typeof value !== 'string') return value === undefined || (typeof value === 'number' && !Number.isFinite(value)) ? 'null' : JSON.stringify(value)
  if (asBlock(value)) return `|${value.endsWith('\n') ? '' : '-'}\n${value.replace(/\n$/, '').split('\n').map((line) => (line ? ' '.repeat(indent) + line : '')).join('\n')}`
  return isPlain(value) ? value : quoted(value)
}

const isEmpty = (v) => (Array.isArray(v) ? v.length === 0 : isObject(v) && Object.keys(v).length === 0)

function write(value, indent) {
  const pad = ' '.repeat(indent)
  // what goes after a "key:" or a "-"
  const after = (v, dash) => {
    if (isEmpty(v)) return Array.isArray(v) ? ' []' : ' {}'
    if (v === null || typeof v !== 'object') return ' ' + scalar(v, indent + 2)
    const inside = write(v, indent + 2)
    return dash ? ' ' + inside.slice(indent + 2) : '\n' + inside
  }
  if (Array.isArray(value)) return value.map((v) => `${pad}-${after(v, true)}`).join('\n')
  return Object.entries(value).map(([k, v]) => `${pad}${keyOf(k)}:${after(v)}`).join('\n')
}

/** `value` as a YAML document. */
export const yamlOf = (value) => (value === null || typeof value !== 'object' ? scalar(value, 2) : isEmpty(value) ? (Array.isArray(value) ? '[]' : '{}') : write(value, 0)) + '\n'
