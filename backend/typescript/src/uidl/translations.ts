// Translation catalogues for multilingual apps (Java's `Translations` record and `TranslationsSupplier`).

/**
 * One locale's message catalogue. Authored as a `type: Translations` file under `specs/ui` (or
 * `specs/ui/translations/<locale>.yaml`, where the file name is the locale); nested maps are addressed with dots,
 * and texts reference a message as `${i18n.orders.title}`.
 */
export interface Translations {
  locale: string;
  messages: Record<string, unknown>;
}

/** The CODE half of the catalogue; a `type: Translations` file wins over it, key by key. */
export abstract class TranslationsSupplier {
  abstract translations(): Translations[];
}
