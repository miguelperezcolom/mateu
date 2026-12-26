// The user-switchable layouts of a listing (`gridLayouts()`), as the wire carries them:
// `gridLayout` is the default the listing opens with, `gridLayouts` the choices the view switcher
// offers. Only table, list, cards and masterDetail are ways of LOOKING at the same rows; auto is
// not a layout and tree is a shape of the data, so neither is offered, and a tree listing offers
// no switcher at all. A declared gridLayout the list leaves out is offered first (it is the
// default). Fewer than two choices = no switcher. (Java's core GridLayouts.)

const SWITCHABLE = ["table", "list", "cards", "masterDetail"];

const isSwitchable = (layout: string | undefined | null): layout is string => typeof layout === "string" && SWITCHABLE.includes(layout);

/** The choices the switcher offers, in order; undefined when there is nothing to switch between. */
export function offeredGridLayouts(declared: string | undefined | null, layouts: readonly unknown[] | undefined | null): string[] | undefined {
  const listed = Array.isArray(layouts) ? layouts.filter((l) => l !== undefined && l !== null).map(String) : [];
  if (declared === "tree" || listed.length === 0) return undefined;
  const offered: string[] = [];
  // a declared default the list leaves out is still a choice: the first one
  if (isSwitchable(declared) && !listed.includes(declared)) offered.push(declared);
  for (const layout of listed) if (isSwitchable(layout) && !offered.includes(layout)) offered.push(layout);
  return offered.length < 2 ? undefined : offered;
}

/** The layout the listing opens with: the declared one, else the first offered one, else auto. */
export function defaultGridLayout(declared: string | undefined | null, layouts: readonly unknown[] | undefined | null): string {
  if (typeof declared === "string" && declared !== "" && declared !== "auto") return declared;
  return offeredGridLayouts(declared, layouts)?.[0] ?? "auto";
}
