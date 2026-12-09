import type ServerSideComponent from "@mateu/shared/apiClients/dtos/ServerSideComponent";

/**
 * The server-side type every definition-only YAML page answers with (Java's SeededYamlPage): ONE
 * type for all of them, so the type alone cannot tell two of those pages apart.
 */
const GENERIC_PAGE = /(^|\.)SeededYamlPage$/

/**
 * The stable identity of the view a server-side component renders, across renders (its id is a
 * fresh uuid on every one): its `serverSideType`, and for a definition-only YAML page — all of
 * which share one type — also its `structureHash` (one per layout; two records of the same page
 * share it). Undefined when it cannot be told (no type, or a YAML page answered without its hash):
 * the caller then keeps the identity it had.
 *
 * Without the hash, going from one YAML listing to another through the menu kept the first one's
 * search: the same element is reused for the next page, and the next page looked like the SAME
 * view, so what the user had typed in the first was restored over the second.
 */
export function viewKeyOf(component: ServerSideComponent | undefined): string | undefined {
    const type = component?.serverSideType
    if (!type) return undefined
    if (!GENERIC_PAGE.test(type)) return type
    return component?.structureHash ? `${type}#${component.structureHash}` : undefined
}
