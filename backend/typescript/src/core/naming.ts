// Name conversions — the same rules as the other three servers (Java's Humanizer, .NET's Naming,
// Python's mateu_ui.core.naming), so every backend calls a field or a constant the same.

/** `first_name` / `firstName` → `"First name"`. */
export function humanize(s: string): string {
  if (!s) return s;
  const out: string[] = [];
  let prevWordChar = false;
  for (const c of s) {
    if (c === "_") {
      if (out.length && out[out.length - 1] !== " ") out.push(" ");
      prevWordChar = false;
      continue;
    }
    const upper = c !== c.toLowerCase() && c === c.toUpperCase();
    if (upper && prevWordChar) out.push(" ");
    out.push(c.toLowerCase());
    prevWordChar = /[\p{L}\p{N}]/u.test(c);
  }
  const text = out.join("").trim();
  return text ? text[0]!.toUpperCase() + text.slice(1) : text;
}

/** A CLASS name as Java's humanizer shows it: also split where letters meet digits
 *  (`W1Hotel` → "W 1 hotel"). */
export function humanizeTypeName(s: string): string {
  return humanize(s).replace(/(?<=\p{L})(?=\p{N})|(?<=\p{N})(?=\p{L})/gu, " ");
}

const WORD_BOUNDARY = /(?<=[A-Z])(?=[A-Z][a-z])|(?<=[^A-Z])(?=[A-Z])|(?<=[A-Za-z])(?=[^A-Za-z])/g;

/** An identifier as Java's `Humanizer.toUpperCaseFirst` shows it (enum members): `CHECK_OUT` → "Check out". */
export function humanizeConstant(s: string): string {
  if (!s) return s;
  let t = s.replace(/\./g, " ").replace(/_/g, " ").replace(/-/g, " ");
  t = t.replace(WORD_BOUNDARY, " ").toLowerCase();
  t = t.replace(/ +/g, " ");
  return t.length > 1 ? t[0]!.toUpperCase() + t.slice(1) : t;
}

/** `snake_case` → `camelCase`; a camelCase name is returned as is (first letter lowered). */
export function camelCase(s: string): string {
  if (!s) return s;
  if (!s.includes("_")) return s[0]!.toLowerCase() + s.slice(1);
  const [head, ...rest] = s.split("_");
  return head + rest.map((p) => (p ? p[0]!.toUpperCase() + p.slice(1) : "")).join("");
}

/** A label as the action id a button derives from it: "Save draft" → "saveDraft". */
export function camelcasize(s: string | undefined): string | undefined {
  if (!s) return s;
  let c = s.replace(/\./g, " ");
  c = c.replace(WORD_BOUNDARY, " ").toLowerCase().replace(/ +/g, " ");
  if (c.length > 1) {
    const parts = c.split(" ");
    c = parts[0] + parts.slice(1).filter(Boolean).map((z) => z[0]!.toUpperCase() + z.slice(1)).join("");
  }
  return c;
}

/** An app density's wire name: `compact` / `dense` (any case, Java's `COMPACT` / `DENSE`) → "compact" /
 *  "dense"; anything else (the ordinary density, blank) = undefined — Java's YamlAppLoader.densityOf. */
export function densityWireName(value: unknown): string | undefined {
  const raw = typeof value === "string" ? value.trim().toLowerCase() : "";
  return raw === "compact" || raw === "dense" ? raw : undefined;
}

/** A page width's wire name — given as the wire name (`fullWidth`) or Java's enum name
 *  (`FULL_WIDTH`); anything else (`AUTO`, blank) = undefined (no app default). */
export function pageWidthWireName(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const raw = value.trim();
  const names: Record<string, string> = { FIXED: "fixed", FULL_WIDTH: "fullWidth", EDGE_TO_EDGE: "edgeToEdge" };
  if (Object.values(names).includes(raw)) return raw;
  return names[raw];
}
