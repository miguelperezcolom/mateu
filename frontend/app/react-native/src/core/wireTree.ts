/**
 * One bad node of a wire tree must never take the screen down (conformance matrix, wire fuzzing):
 * a `null` child or `children` that are not a list threw "Cannot read properties of null (reading
 * 'type')" somewhere down the line — in the controller's own walks and in the renderers — and the
 * render boundary replaced the whole screen. The tree is made safe HERE, once, when a fragment
 * arrives (MateuViewController.applyFragment): every node's `children` becomes a list of nodes, so
 * the controller, the native renderer and the web renderers on this core (Primer, SLDS, UI5) can
 * keep reading `children` as such. Pure: unit-tested with node --test.
 */

type Node = Record<string, unknown>;

/** A wire node: an object (not null, not a list). */
export const isWireNode = (value: unknown): value is Node =>
  !!value && typeof value === 'object' && !Array.isArray(value);

/** A node's children as they may be iterated: always a list, and only of nodes. */
export const wireChildrenOf = (node: unknown): Node[] => {
  const children = isWireNode(node) ? node['children'] : undefined;
  return Array.isArray(children) ? children.filter(isWireNode) : [];
};

const saneChildren = (node: Node): boolean => {
  const children = node['children'];
  return children === undefined || (Array.isArray(children) && children.every(isWireNode));
};

/**
 * Makes every node's `children` of a tree safe to iterate, in place (a well-formed node is left
 * untouched, so what is keyed by a node's identity keeps working). Iterative: a 120-level tree is
 * fine, and a node met twice is walked once. Returns the root.
 */
export function saneWireTree<T>(root: T): T {
  const seen = new Set<object>();
  const stack: unknown[] = [root];
  while (stack.length) {
    const node = stack.pop();
    if (!isWireNode(node) || seen.has(node)) continue;
    seen.add(node);
    if (!saneChildren(node)) node['children'] = wireChildrenOf(node);
    const children = node['children'];
    if (Array.isArray(children)) stack.push(...children);
  }
  return root;
}
