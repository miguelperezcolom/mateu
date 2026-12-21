// The supplier interfaces: the code twins of the page and field decorators, each WINNING over the
// decorator it stands for (Java's TitleSupplier, LabelSupplier…; .NET's I…Supplier; Python's
// …Supplier base classes). A view implements one by declaring the method — `implements` is only
// for the compiler; Mateu looks the method up on the instance.
//
// The port idiom: no request argument (the request is in `currentRequest()`), and the FIELD
// suppliers answer through `…Of(fieldName)` methods — a bare `label(field)` would collide with the
// LookupLabelSupplier's `label(field, id)` and `style()` with a ComponentTreeSupplier's.
import type { Component } from "./components.js";
import type { PageBanner, UICommand } from "./messages.js";

/** The browser-tab title (wins over `@pageTitle`). */
export interface PageTitleSupplier {
  pageTitle(): string;
}
/** The page heading, also the window title (wins over `@title`). */
export interface TitleSupplier {
  title(): string;
}
/** The page subtitle (wins over `@subtitle`). */
export interface SubtitleSupplier {
  subtitle(): string | null | undefined;
}
/** The page banners (win over the `@banner` methods). */
export interface BannerSupplier {
  banners(): PageBanner[];
}
/** The header badges (win over the `@headerBadge` fields); a blank one is skipped. */
export interface HeaderBadgesSupplier {
  headerBadges(): Component[];
}
/**
 * The tone of the page's key figures (`@kpi`) and tabs, so what needs attention stands out. `name` is
 * the figure's field or method, or the tab's (asked by its key, then by its label). A tab in `warning` or
 * `danger` shows a warning sign beside its count, or on its own.
 */
export interface ToneSupplier {
  toneOf(name: string): "info" | "success" | "warning" | "danger" | null | undefined;
}
/** The header toolbar (wins over the `@toolbar` methods). */
export interface ToolbarSupplier {
  toolbar(): Component[];
}
/** The page buttons (win over the `@button` methods). */
export interface ButtonsSupplier {
  buttons(): Component[];
}
/** The page width (`@pageWidth` on the class wins over it). */
export interface PageWidthSupplier {
  pageWidth(): "fixed" | "fullWidth" | "edgeToEdge" | null | undefined;
}
/** Commands answered with every render of the page, after its window title. */
export interface CommandSupplier {
  commands(): UICommand[];
}

/** A field's label (a non-empty answer wins over `@label`). */
export interface LabelSupplier {
  labelOf(fieldName: string): string | null | undefined;
}
/** A field's help text (a non-empty answer wins over `@help`). */
export interface DescriptionSupplier {
  descriptionOf(fieldName: string): string | null | undefined;
}
/** A field's style, on the field metadata (wins over `@fieldStyle`). */
export interface StyleSupplier {
  styleOf(fieldName: string): string | null | undefined;
}
/** A field's stereotype chosen at runtime (a wire name: `"textarea"`). */
export interface StereotypeSupplier {
  stereotypeOf(fieldName: string): string | null | undefined;
}
/** A field's colspan (> 0 wins over `@colspan`). */
export interface ColspanSupplier {
  colspanOf(fieldName: string): number;
}
/** A field or button disabled for this request (a client `disabled` rule, like `@disabled`). */
export interface DisabledSupplier {
  isDisabled(memberName: string): boolean;
}
/** A field required for this request. */
export interface RequiredSupplier {
  isRequired(fieldName: string): boolean;
}
/** A field locked for this request. */
export interface ReadOnlySupplier {
  isReadOnly(fieldName: string): boolean;
}
/** A field or button hidden for this request: it leaves the layout but keeps its state. */
export interface VisibilitySupplier {
  isHidden(memberName: string): boolean;
}

/** The instance's supplier method `name`, bound, when it declares one. */
export function supplier<F extends (...args: never[]) => unknown>(instance: unknown, name: string): F | undefined {
  if (!instance || typeof instance !== "object") return undefined;
  const fn = (instance as Record<string, unknown>)[name];
  return typeof fn === "function" ? (fn.bind(instance) as F) : undefined;
}
