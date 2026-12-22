/* SAVED VIEWS of the listing (prefs.mjs): the menu (this route's views, ★ the default one,
 * «Save current view…»), applying one (navigates to the same route with its filters in the query: the
 * filters-by-URL path, which sets the chips and relaunches the search), saving the current one. */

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

  class listingViews extends ActionChain {

    /**
     * @param {Object} context
     * @param {Object} params
     * @param {string} params.op  menu | action (a view, save, default, delete, clear) | save | cancelSave
     */
    async run(context, { op, value }) {
      if (op === 'menu') return this.menu(context);
      if (op === 'action') return this.action(context, value);
      if (op === 'save') return this.save(context);
      if (op === 'cancelSave') saveDialog().close();
      return undefined;
    }

    /** The menu's options, read when it opens (✓ the view on, ★ the default one). */
    async menu(context) {
      // kept on the server: this listing's views are fetched first
      await bridge.loadSavedViews(bridge.listingScope());
      context.$page.variables.mateuViewsMenu = bridge.viewsMenuOf(bridge.listingScope(), undefined, currentValues(context));
      // oj-menu reads its options when it initializes: the ones the for-each stamps later do not
      // dispatch ojMenuAction until a refresh() (the same trap as the navigation-list)
      await new Promise((r) => requestAnimationFrame(() => r()));
      const menu = document.getElementById('mateuViewsMenu');
      if (menu && menu.refresh) menu.refresh();
    }

    /** A menu option: a saved view (applied), save (the dialog), default / delete (the view on), clear. */
    async action(context, value) {
      const { $page } = context;
      const scope = bridge.listingScope();
      if (value === 'save') {
        $page.variables.mateuViewName = '';
        $page.variables.mateuViewDefault = false;
        $page.variables.mateuViewRenaming = '';
        saveDialog().open();
        return;
      }
      if (value === 'rename') {
        // the same dialog, with the view's name to edit (its values and star stay)
        const active = bridge.activeViewOf(bridge.listSavedViews(scope), currentValues(context));
        if (!active) return;
        $page.variables.mateuViewName = active.name;
        $page.variables.mateuViewRenaming = active.name;
        saveDialog().open();
        return;
      }
      if (value === 'default' || value === 'delete') {
        const active = bridge.activeViewOf(bridge.listSavedViews(scope), currentValues(context));
        if (!active) return;
        try {
          if (value === 'default') await bridge.toggleDefaultView(scope, active.name);
          else await bridge.deleteView(scope, active.name);
        } catch (e) {
          await toast(context, e.message);
        }
        viewsChanged(context);
        return;
      }
      if (value === 'clear') {
        await navigateTo(context, scope);
        return;
      }
      const name = String(value || '').replace(/^view:/, '');
      const view = bridge.listSavedViews(scope).find((v) => v.name === name);
      if (!view) return;
      // a filter renamed or removed since the view was saved: dropped, and the user is told
      const listing = context.$application.variables.mateuListing || {};
      const columnIds = (listing.allColumns || listing.columns || []).map((c) => c && c.field).filter(Boolean);
      const { values, dropped } = bridge.reconcileView(view, bridge.viewKeysOf(bridge.allListingFiltersOf(listing)),
        columnIds.length ? columnIds : undefined);
      if (dropped.length) await toast(context, bridge.chromeText('savedViewStale', { name: view.name, fields: dropped.join(', ') }));
      // its layout: the columns are this route's prefs (read when the listing is drawn), the sort
      // travels in the URL like a shared link's, and so does the page size the view picked
      const layout = bridge.layoutOf(values);
      bridge.writeColumnPrefs(scope, { order: layout.columnOrder, hidden: layout.hiddenColumns });
      // and its result view (none saved = the listing's default), on a listing that offers a choice
      const switcher = listing.gridLayoutSwitcher;
      if (switcher) {
        const offered = switcher.options.some((o) => o.value === layout.gridLayout);
        bridge.writeGridLayout(switcher.scope, offered ? layout.gridLayout : undefined, switcher.defaultLayout);
      }
      const { searchText, ...filters } = bridge.conditionsOf(values);
      await navigateTo(context, bridge.listingUrlOf(scope, filters, searchText,
        { sort: layout.sort, size: layout.pageSize, defaultSize: listing.declaredPageSize }));
    }

    /** The dialog's Save: the current conditions under that name, then a toast saying so. */
    async save(context) {
      const { $page } = context;
      const name = ($page.variables.mateuViewName || '').trim();
      if (!name) return;
      let refused = null;
      const renaming = $page.variables.mateuViewRenaming;
      try {
        if (renaming) await bridge.renameView(bridge.listingScope(), renaming, name);
        else await bridge.saveView(bridge.listingScope(), { name, values: currentValues(context), isDefault: !!$page.variables.mateuViewDefault });
      } catch (e) {
        refused = e.message;
      }
      $page.variables.mateuViewRenaming = '';
      saveDialog().close();
      viewsChanged(context);
      await toast(context, refused || bridge.chromeText('viewSaved', { name }));
    }
  }

  const toast = async (context, text) => {
    context.$page.variables.mateuToastText = text;
    await Actions.callComponentMethod(context, { selector: '#mateuToast', method: 'open' });
  };
  const saveDialog = () => document.getElementById('mateuSaveViewDialog');
  // the conditions AND the layout: the sort asked from the table header, this route's columns
  const currentValues = ({ $application }) => {
    const prefs = bridge.readColumnPrefs(bridge.listingScope()) || {};
    const switcher = ($application.variables.mateuListing || {}).gridLayoutSwitcher;
    return bridge.currentViewValues($application.variables.mateuFilterValues, $application.variables.mateuLastSearchText,
      { sort: $application.variables.mateuListingSort || [], columnOrder: prefs.order, hiddenColumns: prefs.hidden,
        pageSize: bridge.listingSearchSizeOf($application.variables.mateuListing),
        gridLayout: switcher ? switcher.value : undefined },
      ($application.variables.mateuListing || {}).declaredPageSize || 10,
      switcher ? switcher.defaultLayout : undefined);
  };
  // the views button's label is re-evaluated (it names the view on)
  const viewsChanged = ({ $page }) => { $page.variables.mateuViewsVersion = ($page.variables.mateuViewsVersion || 0) + 1; };
  const navigateTo = (context, route) =>
    Actions.fireEvent(context, { name: 'application:mateuNavigate', payload: { route, force: true } });

  return listingViews;
});
