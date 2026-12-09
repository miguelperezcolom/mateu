package io.mateu.uidl.interfaces;

import io.mateu.uidl.annotations.Experimental;
import io.mateu.uidl.data.SavedListingView;
import java.util.List;

/**
 * Where the users' saved listing views are kept when they live on the server (the default for a
 * signed-in user; {@code mateu.saved-views.storage=browser} keeps them in the browser instead).
 *
 * <p>Mateu ships UI only: out of the box an in-memory store is used — per process, bounded, LOST ON
 * RESTART. Register a bean implementing this interface to keep them: {@code
 * io.mateu:mateu-saved-views-jdbc} has a JDBC one, or write your own. Mateu checks every request
 * (the caller, the bounds, the shapes) before calling the store; an {@code owner} is the signed-in
 * caller's name and a {@code scope} one listing (its path) — opaque strings, never mixed.
 */
@Experimental("saved views kept on the server (3.0)")
public interface SavedViewStore {

  /** The owner's views of that listing, in the order they were first saved. */
  List<SavedListingView> list(String owner, String scope);

  /** Saves the view, replacing the owner's view of that listing with the same name. */
  void save(String owner, String scope, SavedListingView view);

  /** Deletes the owner's view of that listing with that name (nothing if there is none). */
  void delete(String owner, String scope, String name);

  /**
   * Makes that view the one the listing opens with, and no other — or none when {@code name} is
   * null.
   */
  void setPreferred(String owner, String scope, String name);
}
