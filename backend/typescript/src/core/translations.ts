// The app's translation catalogue (Java's TranslationRegistry, Python's core/translations.py): TranslationsSupplier
// classes (code) under the `type: Translations` files of the specs directory and `translations/<locale>.yaml`
// (authored wins, key by key). `${i18n.key}` is resolved on the server, per request, for the request's locale: the
// exact one, its language, the fallback (MATEU_I18N_FALLBACK, default `en`), then the key itself, warned once.
import { existsSync, readdirSync, statSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { TranslationsSupplier, type Translations } from "../uidl/translations.js";
import type { Logger } from "./errors.js";
import { currentRequest } from "./request.js";
import { readSpec } from "./unreadable.js";

/** The `${i18n.key}` expression, anywhere inside a text. */
const EXPRESSION = /\$\{\s*i18n\.([A-Za-z0-9_][A-Za-z0-9_.-]*)\s*}/g;
const CONVENTIONAL_DIR = "translations/";

const normalize = (locale: string | null | undefined): string => (locale ?? "").trim().replaceAll("_", "-").toLowerCase();

const isMap = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);

function flatten(prefix: string, messages: unknown, out: Map<string, string>): void {
  if (!isMap(messages)) return;
  for (const [key, value] of Object.entries(messages)) {
    const full = prefix ? `${prefix}.${key}` : key;
    if (isMap(value)) flatten(full, value, out);
    else if (value !== null && value !== undefined) out.set(full, String(value));
  }
}

function yamlFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .sort()
    .flatMap((name) => {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) return yamlFiles(full);
      return [".yaml", ".yml"].includes(extname(name)) ? [full] : [];
    });
}

export interface TranslationRegistryOptions {
  /** The specs directory; null: only the suppliers. */
  directory?: string | null;
  /** The registered classes; the `TranslationsSupplier` subclasses among them are read. */
  classes?: Function[];
  /** The app's pinned language; else the request's `Accept-Language`. */
  locale?: string | null;
  logger?: Pick<Logger, "warn">;
}

export class TranslationRegistry {
  /** locale (lower-case BCP 47) → key → text. */
  private readonly catalogue = new Map<string, Map<string, string>>();
  private readonly warned = new Set<string>();
  private readonly pinned: string | null;
  private readonly logger: Pick<Logger, "warn">;

  constructor(options: TranslationRegistryOptions = {}) {
    this.pinned = options.locale?.trim() || null;
    this.logger = options.logger ?? console;
    for (const cls of options.classes ?? []) {
      if (!(cls.prototype instanceof TranslationsSupplier)) continue;
      try {
        for (const each of new (cls as new () => TranslationsSupplier)().translations() ?? []) this.add(each);
      } catch (e) {
        this.logger.warn(`Translations: ${cls.name} failed (${(e as Error).message})`);
      }
    }
    if (options.directory) this.load(options.directory);
  }

  private add({ locale, messages }: Translations): void {
    const key = normalize(locale);
    if (!key) return;
    const into = this.catalogue.get(key) ?? new Map<string, string>();
    flatten("", messages, into);
    this.catalogue.set(key, into);
  }

  private load(directory: string): void {
    for (const file of yamlFiles(directory)) {
      const path = relative(directory, file).replace(/\\/g, "/");
      const { data, problem } = readSpec(file, directory);
      const conventional = path.startsWith(CONVENTIONAL_DIR);
      if (problem) {
        if (conventional) this.logger.warn(`Failed to read translations ${problem}`);
        continue;
      }
      if (!isMap(data)) continue;
      const kind = String(data["type"] ?? "");
      if (kind !== "Translations" && !(conventional && !kind)) continue;
      const locale = String(data["locale"] ?? "").trim() || path.slice(path.lastIndexOf("/") + 1).replace(/\.ya?ml$/, "");
      this.add({ locale, messages: isMap(data["messages"]) ? data["messages"] : {} });
    }
  }

  /** The UI language of the request in flight; undefined when nothing says (the fallback then applies). */
  locale(): string | undefined {
    return this.pinned ?? currentRequest().locale ?? undefined;
  }

  hasTranslations(): boolean {
    return this.catalogue.size > 0;
  }

  /** The text of `key` for `locale`, then its language, then the fallback; undefined when no catalogue has it. */
  message(key: string, locale: string | null | undefined = this.locale()): string | undefined {
    for (const candidate of candidates(locale)) {
      const found = this.catalogue.get(candidate)?.get(key);
      if (found !== undefined) return found;
    }
    return undefined;
  }

  /** `${i18n.key}` expressions in `text` resolved for `locale`. */
  interpolate(text: string, locale: string | undefined = this.locale()): string {
    if (!text.includes("i18n.")) return text;
    return text.replace(EXPRESSION, (_all, key: string) => {
      const found = this.message(key, locale);
      if (found !== undefined) return found;
      const marker = `${normalize(locale)}#${key}`;
      if (!this.warned.has(marker)) {
        this.warned.add(marker);
        this.logger.warn(`Missing translation '${key}' for locale '${locale ?? ""}' — showing the key`);
      }
      return key;
    });
  }

  /** A copy of `node` with every `${i18n.…}` resolved for the request's locale. */
  translateTree<T>(node: T): T {
    if (typeof node === "string") return this.interpolate(node) as T;
    if (Array.isArray(node)) return node.map((n) => this.translateTree(n as unknown)) as T;
    if (isMap(node)) return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, this.translateTree(v)])) as T;
    return node;
  }

  /** `text` as each locale of the catalogue says it: as a key, or its expressions. */
  inEveryLanguage(text: string): string[] {
    return [...this.catalogue.keys()].map((locale) => {
      const said = text.replace(EXPRESSION, (_all, key: string) => this.message(key, locale) ?? key);
      return this.message(said, locale) ?? said;
    });
  }
}

/** The locales tried for a request locale, most specific first, de-duplicated. */
function candidates(locale: string | null | undefined): string[] {
  const out = new Set<string>();
  for (const each of [normalize(locale), normalize(process.env["MATEU_I18N_FALLBACK"]?.trim() || "en")]) {
    if (!each) continue;
    out.add(each);
    out.add(each.split("-", 1)[0]!);
  }
  return [...out];
}
