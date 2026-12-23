# A WYSIWYG rich-text field for Primer, UI5 and SLDS

Status: proposal, 2026-12-23. Not implemented.

## Today

A `richText` field holds HTML. Lumo and Aura edit it in `mateu-rich-text-editor`, built on Tiptap 3 /
ProseMirror. Redwood uses Spectra's own editor. Primer, UI5 and SLDS show the HTML source in a text area
with a Preview tab (`react-renderer/views/render/fields/markup.tsx`), so a user who does not know HTML
cannot write rich text there.

## Options

| | Library | Licence | Size | Accessibility | For us |
|---|---|---|---|---|---|
| A | **Tiptap 3 / ProseMirror**, toolbar drawn with the kit | MIT | Lumo's editor chunk is 414 kB, 129 kB gzipped, loaded on demand | the text area is a named multi-line textbox; the toolbar is ours | already a dependency: same HTML out, same rules, no new licence |
| B | Lexical + `@lexical/react` | MIT | not measured | same split: the toolbar is ours | a second editor with its own document model: HTML would differ from Lumo's |
| C | Quill 2 | BSD-3-Clause | not measured | brings its own toolbar and theme | already rejected on Lumo: it lost the caret inside a shadow root |
| D | Reuse the Lit element `mateu-rich-text-editor` | MIT | A plus Lit | as Lumo | Lit is kept out of the React bundles on purpose, and its look is Lumo's |
| E | UI5's own rich-text editor (UI5 only) | to check: it wraps TinyMCE | to check | to check | solves one kit of three |

## Recommendation: A

- One shared view in `react-renderer`, replacing `MarkupEditor` for `richText` only. `html` and
  `markdown` keep source + preview: their author wants the source.
- `@tiptap/core` and `@tiptap/starter-kit` directly, without `@tiptap/react`: the element needs only a
  ref and a transaction listener, as on Lumo.
- The list of tools (`MARKS`) moves out of the Lit element to a shared module, so every renderer offers
  the same ones with the same names.
- Loaded with `import()`, with a skeleton in its place. The first load does not grow.
- Keep an "HTML" tab, so nobody loses what they can do today.

## Accessibility

- The textbox takes its name from the field's label and its description from the help and the error, like
  every field (`FieldShell`).
- The toolbar is `role="toolbar"` with one tab stop and arrow keys between buttons, and each button has
  `aria-pressed`. Lumo's has a tab stop per button: fix both together.
- The link dialog is the kit's. Lumo uses `window.prompt`.
- Tab leaves the editor. In a list, Tab indents, so Escape and then Tab must leave it.

## Sanitizing

- Going in: the value passes `sanitizeHtml` (`react-renderer/render/safeHtml.ts`) before the editor reads
  it. ProseMirror also drops everything outside its schema.
- Links: only `https:`, `http:`, `mailto:` and paths, the rule Lumo already applies.
- Coming out: unchanged. The browser is not a trust boundary: the read-only view sanitizes when it draws,
  and an application that sends the HTML elsewhere sanitizes it on the server. The docs should say so.
- A value with markup the schema does not know (a table) would lose it on the first edit. Open such a value
  in the HTML tab with a notice.

## Size of the work

About 300 lines and one PR: the shared view, the tool list, styles in the contract tokens, unit tests and
one browser journey (type, bold, save, reopen) on the three kits. The licence gate and the notices already
know Tiptap; each kit's lockfile gains it.
