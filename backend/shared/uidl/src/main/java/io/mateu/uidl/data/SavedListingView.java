package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;
import java.util.Map;

/**
 * One saved view of a listing: a name the user gave and the conditions of its smart search bar
 * (keyword + filter values by state key: {@code searchText}, {@code <field>}, {@code
 * <field>_from}/{@code _to}…), plus whether the listing opens with it.
 *
 * @param name the user's name for it, unique within the listing
 * @param values the conditions, by state key (scalars or lists of scalars)
 * @param preferred whether the listing opens with this view applied (at most one per listing)
 */
@lombok.Builder
@Experimental("saved views kept on the server (3.0)")
public record SavedListingView(String name, Map<String, Object> values, boolean preferred) {

  public SavedListingView {
    values = values != null ? Map.copyOf(values) : Map.of();
  }
}
