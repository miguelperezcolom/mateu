// The page around a composed (tree-supplier) view's tree (Java's ComponentTreeSupplierMapper.withPageBars +
// SelfNamingTree): its bars and declared header pieces, or the title nothing else would draw. A view declaring
// none renders as it did.
import type { ComponentDto } from "../../dtos/build.js";

type Meta = Record<string, any>;
type Node = { metadata?: Meta; id?: string; children?: Node[] };

const MAX_DEPTH = 6;

function opensWithHero(node: Node | undefined): boolean {
  for (let depth = 0; node && depth < MAX_DEPTH; depth++) {
    if (node.metadata?.type === "HeroSection") return true;
    node = node.children?.[0];
  }
  return false;
}

/** Whether something in the tree names the page. */
function names(node: Node | undefined, depth = 0): boolean {
  // an island (a server-side component inside the tree) names only itself
  if (!node || depth > MAX_DEPTH || (node as { type?: string }).type === "ServerSide") return false;
  const m = node.metadata;
  const type = m?.type;
  if (type === "HeroSection" || type === "EntityHeader") return true;
  if ((type === "Page" || type === "Form" || type === "Crud") && typeof m!.title === "string" && m!.title.trim()) return true;
  if (type === "Text" && (node.id?.endsWith("title") || ((m!.container === "h1" || m!.container === "h2") && String(m!.text ?? "").trim()))) return true;
  return (node.children ?? []).some((child) => names(child, depth + 1));
}

const some = (value: unknown): boolean => (Array.isArray(value) ? value.length > 0 : value !== undefined && value !== null);

const OWN_TO_THE_PAGE = new Set(["pageTitle", "pageType", "pageWidth", "toc", "favicon", "fabs", "breadcrumbs", "noBreadcrumbs", "avatar", "header", "footer"]);

export function composedPageHeader(page: Meta, tree: ComponentDto[], titled: boolean): Meta | undefined {
  const nodes = tree as unknown as Node[];
  const hero = opensWithHero(nodes[0]);
  const subtitle = hero ? undefined : page.subtitle;
  const overline = hero ? undefined : page.overline;
  const namesItself = nodes.some((node) => names(node));
  const declared = [page.toolbar, page.buttons, subtitle, overline, page.timestamp, page.peerNav, page.switcher, page.badges, page.kpis, page.banners].some(some);
  if (!declared && !(titled && page.title && !namesItself)) return undefined;
  const carried = Object.fromEntries(Object.entries(page).filter(([key]) => !OWN_TO_THE_PAGE.has(key)));
  const title = namesItself ? undefined : page.title;
  return { ...carried, title, subtitle, overline, titleIsText: title ? page.titleIsText : undefined };
}
