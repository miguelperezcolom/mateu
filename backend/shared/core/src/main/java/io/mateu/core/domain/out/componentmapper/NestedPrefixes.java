package io.mateu.core.domain.out.componentmapper;

/**
 * The id prefix of a nested form's fields and actions: the path of the fields that hold it, each
 * followed by {@code -} ({@code conditions-prices-}). A nested form inside a nested form used to
 * get {@code conditions--prices-} (the parent prefix already ends with {@code -}), which named
 * fields the flattened state never carries ({@code conditions-prices-rateCode}) and actions nobody
 * advertised.
 */
public final class NestedPrefixes {

  /**
   * The prefix of the nested form held by the field {@code fieldName} of a form at {@code prefix}.
   */
  public static String child(String prefix, String fieldName) {
    if (prefix == null || prefix.isEmpty()) {
      return fieldName + "-";
    }
    return (prefix.endsWith("-") ? prefix : prefix + "-") + fieldName + "-";
  }

  private NestedPrefixes() {}
}
