// The wire normaliser of the matrix's contract diff — the corpus rules (conformance/README.md
// "Normalisation"), the same as backend/typescript/test/conformance/normalise.ts: drop generated
// ids (not an action's id), defaults ("absent == default") except MEANINGFUL_ZERO, mask the error
// boundary's reference, sort keys.
const VOLATILE = new Set(['id', 'structureHash', 'generatedAt', 'serverSideType', 'homeServerSideType']);
export const MEANINGFUL_ZERO = new Set(['duration', 'visible', 'opened', 'open', 'searchable', 'centered', 'asideSticky', 'debounceMillis']);
const REFERENCE = /Reference: [A-Za-z0-9-]+/g;

const isZero = (v) => v === false || v === 0;
const isDefault = (v) => v === null || v === undefined || v === false || v === 0 || v === ''
  || (Array.isArray(v) && v.length === 0)
  || (typeof v === 'object' && v !== null && !Array.isArray(v) && Object.keys(v).length === 0);

export function normalise(node, inActions = false) {
  if (Array.isArray(node)) return node.map((v) => normalise(v, inActions));
  if (node && typeof node === 'object') {
    const out = {};
    for (const key of Object.keys(node).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) {
      if (VOLATILE.has(key) && !(key === 'id' && inActions)) continue;
      const value = normalise(node[key], key === 'actions');
      if (isDefault(value) && !(MEANINGFUL_ZERO.has(key) && isZero(value))) continue;
      out[key] = value;
    }
    return out;
  }
  if (typeof node === 'string' && REFERENCE.test(node)) {
    REFERENCE.lastIndex = 0;
    return node.replace(REFERENCE, 'Reference: <ref>');
  }
  return node;
}
