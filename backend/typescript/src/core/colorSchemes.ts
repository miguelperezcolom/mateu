// An app's DEFAULT colour scheme (`@app("…", { defaultColorScheme: "dark" })`, YAML
// `defaultColorScheme:`) on the wire and on the served page (Java's io.mateu.core.infra.ColorSchemes).
// The page carries it as <meta name="mateu-color-scheme" content="dark"> right after <head>, ahead
// of the renderer's early theme script (assets/mateu-theme.js), which paints that scheme before the
// first frame unless the user stored a choice of their own. "system" (the default) writes nothing.

/** The name of the meta tag that carries the app's default scheme. */
export const COLOR_SCHEME_META = "mateu-color-scheme";

/** The colour schemes an app may open in; "system" follows the device. */
export type ColorScheme = "light" | "dark" | "system";


/** "light" / "dark" (any case, trimmed) on the wire; "system", blank or anything else → undefined. */
export function colorSchemeWireValue(scheme: unknown): "light" | "dark" | undefined {
  const raw = typeof scheme === "string" ? scheme.trim().toLowerCase() : "";
  return raw === "light" || raw === "dark" ? raw : undefined;
}

/** `html` with the mateu-color-scheme meta right after `<head>` (before any script); unchanged for
 *  no scheme, a page without `<head>`, or one that already has it. */
export function withColorScheme(html: string, scheme: string | undefined): string {
  if (!scheme || html.includes(`name="${COLOR_SCHEME_META}"`)) return html;
  if (scheme !== "light" && scheme !== "dark") return html;
  const end = headOpenEnd(html);
  if (end < 0) return html;
  return html.slice(0, end) + `<meta name="${COLOR_SCHEME_META}" content="${scheme}">` + html.slice(end);
}

/** Index just past the first `<head>` / `<head …>` open tag, or -1 — a plain scan (no regex: a
 *  backtracking pattern over page input was flagged as a ReDoS risk). */
function headOpenEnd(html: string): number {
  for (let at = html.indexOf("<head"); at >= 0; at = html.indexOf("<head", at + 5)) {
    const next = html.charAt(at + 5);
    if (next === ">") return at + 6;
    if (next === " " || next === "\t" || next === "\n" || next === "\r" || next === "\f") {
      const close = html.indexOf(">", at + 5);
      return close < 0 ? -1 : close + 1;
    }
  }
  return -1;
}
