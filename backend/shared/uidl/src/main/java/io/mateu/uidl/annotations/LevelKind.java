package io.mateu.uidl.annotations;

/**
 * What a level of the navigation path is (see {@link Level}): a {@link #COLLECTION} — a list or a
 * tree of records — or one {@link #RECORD}. On the wire, in the trail, as {@code "collection"} and
 * {@code "record"}.
 */
public enum LevelKind {

  /** A list or a tree of records ({@code /customers}, {@code /customers/acme/orders}). */
  COLLECTION,

  /** One record ({@code /customers/acme}, {@code /customers/acme/orders/1234}). */
  RECORD;

  /** The wire spelling: {@code collection} or {@code record}. */
  public String wireValue() {
    return name().toLowerCase(java.util.Locale.ROOT);
  }
}
