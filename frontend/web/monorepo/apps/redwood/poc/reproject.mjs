import { HOST_ID, hostContentOf, entityHeaderOf, withSubresources, islandContentOf, mergeNestedContent, wizardOf, activeTabsRevealing, listingOf } from './reduceContexts.mjs'

// RE-PROJECTION after a change of CLIENT state (a panel folded, a tab, a carousel slide, a Grid
// page, tiles reordered): the content is projected again from the registry already in memory —
// no round trip to the server. The page chains (panelToggled, tilesReordered, uiValueChanged)
// used to repeat this inline, each a slightly different copy; they call this now.

/**
 * The content variables to assign after a client-side change: `hostContent` (null when the host
 * content is not the surface on screen — a wizard step, an empty host — so the chain leaves it
 * alone) and `island` (the island projection with its content refreshed, or null).
 *
 * @param {object} vars  the application variables the chains read (mateuRegistry, mateuHostTitle,
 *                       mateuActiveTabs, mateuHostContent, mateuIsland, mateuIslandId, mateuNestedId)
 * @param {object} [islandDraft]  what was typed in the island (page variable mateuIslandDraft)
 * @param {object} [draft]        what was typed in the page (page variable mateuDraft)
 */
/**
 * The page's embedded island (the one the island dance loaded: `mateuIslandId`) projected for the
 * host content to merge in its slot — with what was typed in it (`islandDraft`) over its state, so a
 * re-projection (another tab chosen, a panel folded) keeps showing it. Null without one. Without
 * this a re-projection dropped the island: back on its tab the slot was empty.
 */
export function pageIslandBlocksOf(vars, islandDraft) {
  const contexts = (vars && vars.mateuRegistry && vars.mateuRegistry.contexts) || {}
  const ctx = vars && vars.mateuIslandId ? contexts[vars.mateuIslandId] : null
  if (!ctx || !ctx.tree) return null
  return islandContentOf(withDraft(ctx, islandDraft))
}

/** A context with what was typed and not sent yet over its state: the fields are painted with it. */
export function withDraft(ctx, draft) {
  return ctx && draft && typeof draft === 'object' && Object.keys(draft).length
    ? { ...ctx, state: { ...(ctx.state || {}), ...draft } } : ctx
}

export function reprojectedContentOf(vars, islandDraft, draft) {
  const reg = vars && vars.mateuRegistry
  const contexts = (reg && reg.contexts) || {}
  const host = withDraft(contexts[HOST_ID], draft)
  let hostContent = null
  const shown = Array.isArray(vars.mateuHostContent) ? vars.mateuHostContent : []
  if (host && shown.length && !wizardOf(host)) {
    const projected = hostContentOf(host, pageIslandBlocksOf(vars, islandDraft), {
      title: vars.mateuHostTitle || '',
      activeTabs: vars.mateuActiveTabs,
      // the header band already paints the host's EntityHeader: without this it came back in the content
      dropEntityHeader: !!entityHeaderOf(host),
    }) || []
    hostContent = withSubresources(projected, contexts, { activeTabs: vars.mateuActiveTabs })
  }
  let island = null
  const islandCtx = withDraft(vars.mateuIslandId ? contexts[vars.mateuIslandId] : null, islandDraft)
  if (islandCtx && vars.mateuIsland) {
    let content = islandContentOf(islandCtx)
    const nestedCtx = vars.mateuNestedId ? contexts[vars.mateuNestedId] : null
    const nested = nestedCtx ? islandContentOf(nestedCtx) : null
    if (content && nested) content = mergeNestedContent(content, nested)
    island = { ...vars.mateuIsland, content }
  }
  // a page that IS a listing: its columns measured again (the reader's text spacing, dense in or out);
  // only the widths are swapped in, so its rows, filters and selection stay as they are
  let listing = null
  if (host && vars.mateuListing) {
    const fresh = listingOf(host)
    const columnFit = fresh ? fresh.columnFit : null
    if (JSON.stringify(columnFit) !== JSON.stringify(vars.mateuListing.columnFit || null)) listing = { ...vars.mateuListing, columnFit }
  }
  return { hostContent, island, listing }
}

/**
 * A save the BROWSER refused (validationRequired): when its first invalid field sits in a tab that is
 * not on screen, the tabs on the way are selected and the host content projected again, so the field
 * is in the DOM before it is marked and focused (A3). → { mateuActiveTabs, mateuHostContent } to
 * assign, or null when every invalid field is already reachable.
 */
export function revealedTabsVarsOf(vars, fieldIds) {
  const contexts = (vars && vars.mateuRegistry && vars.mateuRegistry.contexts) || {}
  const host = contexts[HOST_ID]
  if (!host || !host.tree) return null
  const activeTabs = activeTabsRevealing(host.tree, fieldIds, vars.mateuActiveTabs)
  if (activeTabs === vars.mateuActiveTabs) return null
  const { hostContent } = reprojectedContentOf({ ...vars, mateuActiveTabs: activeTabs })
  return hostContent ? { mateuActiveTabs: activeTabs, mateuHostContent: hostContent } : { mateuActiveTabs: activeTabs }
}
