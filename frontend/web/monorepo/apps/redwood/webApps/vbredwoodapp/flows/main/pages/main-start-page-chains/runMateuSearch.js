/* Phase 4: listing search — the text travels in componentState.searchText (that is how
 * SearchActionHandler reads it); the response is a data-only fragment that merges the rows into
 * ctx.data.crud.page, and the table is re-projected here. */

define([
  'vb/action/actionChain',
  'vb/action/actions',
  'resources/js/mateu-bridge',
], (
  ActionChain,
  Actions,
  bridge,
) => {
  'use strict';

  class runMateuSearch extends ActionChain {

    /**
     * @param {Object} context
     * @param {Object} params
     * @param {string} params.searchText
     * @param {number} [params.page]  the requested page (the table footer); without it, the first one
     */
    async run(context, { searchText, page }) {
      const { $application } = context;

      // same as in runMateuAction: the listing is searched on the backend it was loaded from
      const base = bridge.baseOf($application.variables.mateuRegistry)
        || bridge.mateuBase($application.constants.mateuBaseUrl);
      const before = $application.variables.mateuRegistry;
      const host = before.contexts[bridge.HOST_ID];
      const listing = bridge.listingOf(host);
      if (!listing) {
        return;
      }

      // infinite scrolling: only the page after the rows on screen adds to them; anything else starts over
      const more = !!listing.infinite && page > 0 && !!listing.paging && page === listing.paging.pageNumber + 1;
      if (listing.infinite && !more) page = 0;

      // applied filters (the smart search chips) and the header's sort → travel in the
      // componentState, which is where SearchActionHandler reads them; a range takes two keys.
      // Paging keeps text, filters and sort; searching or filtering goes back to the first page.
      const componentState = bridge.listingSearchStateOf(host.state, {
        searchText,
        page: page || 0,
        // the user's pick (pager, URL, saved view) > the listing's default (listingControls.mjs)
        size: bridge.listingSearchSizeOf(listing),
        filters: $application.variables.mateuFilterValues || {},
        sort: $application.variables.mateuListingSort || [],
      });
      $application.variables.mateuLastSearchText = searchText == null ? '' : searchText;
      bridge.openTreeRowsOnNewSearch(searchText, $application.variables.mateuFilterValues);
      const route = $application.variables.mateuSelectedRoute;
      const increment = await bridge.runMateuAction(base, host, route, 'search', componentState, { appState: $application.variables.mateuAppState || {} });
      const reg = bridge.reduceContexts(before, increment);
      if (more) bridge.appendListingRows(before, reg);
      bridge.applyDomEffects(reg.effects, reg);
      $application.variables.mateuRegistry = reg;

      // the URL states the listing's state — filters, text, PAGE and SORT — as in Vaadin and in
      // the static bundle: coming back from a record, reloading or sharing the link keeps it.
      // pushState: a page, a sort or a search the user asked for is a history entry — Back returns
      // to the previous one (onMateuNavigate reloads it from the URL), as the listing doc promises
      const full = bridge.listingUrlOf(route || '', $application.variables.mateuFilterValues || {},
        $application.variables.mateuLastSearchText || '',
        { page: more ? 0 : page || 0, sort: $application.variables.mateuListingSort || [],
          size: bridge.listingSearchSizeOf(listing), defaultSize: listing.declaredPageSize });
      bridge.pushListingUrl(full);

      // quick filters declared to fold are chips from here on (listingControls.mjs foldedFiltersOf)
      bridge.noteAppliedFilters($application.variables.mateuFilterValues);
      const refreshed = bridge.listingOf(reg.contexts[bridge.HOST_ID]);
      const rowsMoved = !bridge.sameRowsInPlace(refreshed ? refreshed.rows : [], $application.variables.mateuListingRows);
      // more rows of an infinite listing redraw its cards: their boxes stay as checked
      $application.variables.mateuListing = more
        ? bridge.withCheckedCards(refreshed, $application.variables.mateuListingSelection) : refreshed;
      $application.variables.mateuListingRows = refreshed ? refreshed.rows : [];
      bridge.forgetEditedRows(); // the rows are the server's again (inline editing, R-3)
      // another page, another order, other rows: the selection (the page's _rowNumber keys) is not inherited
      // (rows added at the end move nothing: what is checked stays)
      if (!more && (page || rowsMoved)) {
        bridge.clearTableSelection(document.getElementById('mateuTable'));
        $application.variables.mateuListingSelection = { all: false, keys: [], except: [] };
      }
      // the filter chips are NOT re-projected here: smart-filters itself carries them, being
      // the one that launched this search (reassigning its config would close the open popup) —
      // unless quick filters just became chips, or fields again: its filters are others now
      if (refreshed && (refreshed.quickFilters || []).length !== (listing.quickFilters || []).length) {
        $application.variables.mateuSmartFilters = await bridge.smartFiltersOf(refreshed.filters || [],
          $application.variables.mateuFilterValues || {}, $application.variables.mateuLastSearchText || '');
      }
    }
  }

  return runMateuSearch;
});
