#!/usr/bin/env node
/**
 * Wire fuzzing (conformance/matrix/README.md): component trees generated from the wire schema
 * (backend/shared/uidl/wire-schema.json), seeded so every case is reproducible. Each case is a
 * VerticalLayout holding a marker Text ("fuzz-marker-<seed>") and the generated subtree:
 *
 * - `valid`: every node a real component type with members of the schema's types (random values,
 *   long and RTL texts, empty lists…). A renderer must draw the marker and throw nothing.
 * - `invalid`: the same, then ONE deliberate defect: an unknown type, a member of the wrong JSON
 *   type, metadata missing, children that are not a list, a 20 000-character text, a 120-level
 *   nesting, an HTML/script payload in every text, a null child… A renderer must still draw the
 *   marker (the defect stays inside the component) or show an error the user can read — never a
 *   blank screen, never an uncaught exception, never run the payload.
 *
 *   node conformance/matrix/fuzz-gen.mjs --seed 7 [--invalid]       one case, printed
 *   node conformance/matrix/fuzz-gen.mjs --count 40 --seed 1000      40 cases (half invalid) as JSON
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const here = dirname(fileURLToPath(import.meta.url));
const schema = JSON.parse(readFileSync(join(here, '..', '..', 'backend', 'shared', 'uidl', 'wire-schema.json'), 'utf8'));
const defs = schema.$defs;

/** mulberry32: small, fast, seeded. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Component types a page can hold. Shell/page-level types (App, Form…) and the ones that need a
// live server answer (chat streams, micro frontends) are left out: the fuzz is about drawing.
const EXCLUDED = new Set(['AppDto', 'MicroFrontendDto', 'ChatDto', 'ContentSlotDto', 'CustomComponentDto', 'ElementDto', 'BpmnDto', 'MapDto', 'CookieConsentDto']);
const COMPONENT_TYPES = defs.ComponentMetadataDto.oneOf.map((r) => r.$ref.split('/').pop()).filter((n) => !EXCLUDED.has(n) && defs[n]);
const CONTAINERS = new Set(['VerticalLayoutDto', 'HorizontalLayoutDto', 'FormLayoutDto', 'ContainerDto', 'ScrollerDto', 'FullWidthDto', 'CardDto', 'SplitLayoutDto', 'TabLayoutDto', 'AccordionLayoutDto', 'BoardLayoutDto', 'MasterDetailLayoutDto', 'FormSectionDto', 'FormSubSectionDto', 'DetailsDto']);

const TEXTS = ['Hello', '', 'Donaudampfschifffahrtsgesellschaftskapitänswitwenrentenversicherung', 'مرحبا بالعالم', '日本語のテキスト', 'A sentence long enough to wrap over several lines in a narrow column of a form layout on a phone.', '0', '-1', 'null', '🙂 emoji', 'Line\nbreak'];

function make(seed, invalid) {
  const r = rng(seed);
  const pick = (a) => a[Math.floor(r() * a.length)];
  const int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1));

  const value = (s, depth) => {
    if (!s) return null;
    if (s.$ref) {
      const name = s.$ref.split('/').pop();
      const d = defs[name];
      if (name === 'ComponentDto') return depth < 3 ? component(depth + 1) : null;
      if (name === 'ComponentMetadataDto') return metadata(pick(COMPONENT_TYPES), depth + 1);
      return value(d, depth + 1);
    }
    if (s.oneOf) return value(pick(s.oneOf), depth);
    if (s.enum) return pick(s.enum);
    if (s.const !== undefined) return s.const;
    switch (s.type) {
      case 'string': return pick(TEXTS);
      case 'boolean': return r() < 0.5;
      case 'integer': return pick([0, 1, 3, 12, -1, 1000]);
      case 'number': return pick([0, 0.4, 1, 99.99, -3.5, 1e6]);
      case 'array': return depth > 4 ? [] : Array.from({ length: int(0, 3) }, () => value(s.items, depth + 1));
      case 'object': {
        if (!s.properties) return {};
        const o = {};
        for (const [k, v] of Object.entries(s.properties)) if (r() < 0.6) o[k] = value(v, depth + 1);
        return o;
      }
      default: return null;
    }
  };
  function metadata(name, depth) {
    const d = defs[name];
    const md = {};
    for (const [k, v] of Object.entries(d.properties ?? {})) {
      if (k === 'type') { md.type = v.const; continue; }
      if (r() < 0.7) md[k] = value(v, depth);
    }
    return md;
  }
  function component(depth) {
    const name = pick(COMPONENT_TYPES);
    const children = CONTAINERS.has(name) && depth < 4 ? Array.from({ length: int(0, 3) }, () => component(depth + 1)) : [];
    return { type: 'ClientSide', id: `fz-${seed}-${depth}-${int(0, 1e6)}`, metadata: metadata(name, depth), children };
  }

  const subtree = component(1);
  let defect = null;
  if (invalid) {
    const defects = {
      'unknown-type': () => { subtree.metadata.type = 'NoSuchComponent' + seed; },
      'wrong-member-types': () => { for (const k of Object.keys(subtree.metadata)) if (k !== 'type') subtree.metadata[k] = pick([42, 'x', true, [], { a: 1 }, null]); },
      'metadata-missing': () => { delete subtree.metadata; },
      'metadata-null': () => { subtree.metadata = null; },
      'children-not-a-list': () => { subtree.children = { 0: 'not a list' }; },
      'null-child': () => { subtree.children = [null, ...(subtree.children ?? [])]; },
      'huge-text': () => { subtree.children = [{ type: 'ClientSide', metadata: { type: 'Text', text: 'W'.repeat(20000) }, children: [] }]; },
      'deep-nesting': () => {
        let node = { type: 'ClientSide', metadata: { type: 'Text', text: 'deep' }, children: [] };
        for (let i = 0; i < 120; i++) node = { type: 'ClientSide', metadata: { type: 'VerticalLayout' }, children: [node] };
        Object.assign(subtree, node);
      },
      'html-payload': () => {
        const payload = '<img src=x onerror="window.__mateuXss=1"><script>window.__mateuXss=1</script>';
        const poison = (n) => {
          if (!n || typeof n !== 'object') return;
          for (const [k, v] of Object.entries(n)) {
            if (typeof v === 'string' && k !== 'type' && k !== 'id') n[k] = payload + v;
            else poison(v);
          }
        };
        poison(subtree);
        subtree.metadata = { type: 'Text', text: payload };
      },
      'type-not-clientside': () => { subtree.type = 'Bogus'; },
      'unknown-members': () => { subtree.metadata.__proto_poison = { polluted: true }; subtree.metadata.constructor = 'x'; },
    };
    defect = pick(Object.keys(defects));
    defects[defect]();
  }
  const tree = {
    type: 'ClientSide',
    metadata: { type: 'VerticalLayout', spacing: true },
    children: [{ type: 'ClientSide', metadata: { type: 'Text', text: `fuzz-marker-${seed}` }, children: [] }, subtree],
  };
  return { seed, kind: invalid ? 'invalid' : 'valid', defect, root: subtree.metadata?.type ?? null, tree };
}

export function fuzzCases(count, seed0) {
  return Array.from({ length: count }, (_, i) => make(seed0 + i, i % 2 === 1));
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const { values } = parseArgs({ options: { seed: { type: 'string', default: '1' }, count: { type: 'string' }, invalid: { type: 'boolean', default: false } } });
  const seed = Number(values.seed);
  const out = values.count ? fuzzCases(Number(values.count), seed) : make(seed, values.invalid);
  process.stdout.write(JSON.stringify(out) + '\n');
}
