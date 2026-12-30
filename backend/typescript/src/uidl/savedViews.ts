// Saved listing views kept on the server (EXPERIMENTAL; Java's SavedViewStore and SavedListingView). The views a
// signed-in user saves from a list's search bar live here (`savedViews: "browser"` keeps them in the browser). Mateu
// checks every request — the owner is the signed-in caller, names and values are bounded — before calling the store.
// The default store is in memory: per process, bounded and LOST ON RESTART; pass your own as `savedViewStore`.

export interface SavedListingView {
  name: string;
  /** The search bar's conditions by state key (`searchText`, `<field>`, `<field>_from`…). */
  values: Record<string, unknown>;
  /** The view the list opens with. */
  preferred: boolean;
}

export interface SavedViewStore {
  /** The owner's views of that list, in the order they were first saved. */
  list(owner: string, scope: string): SavedListingView[] | Promise<SavedListingView[]>;
  /** Saves the view, replacing the owner's view of that list with the same name. */
  save(owner: string, scope: string, view: SavedListingView): void | Promise<void>;
  /** Deletes the owner's view with that name (nothing if none). */
  delete(owner: string, scope: string, name: string): void | Promise<void>;
  /** Makes that view the one the list opens with, and no other; none when `name` is undefined. */
  setPreferred(owner: string, scope: string, name: string | undefined): void | Promise<void>;
}
