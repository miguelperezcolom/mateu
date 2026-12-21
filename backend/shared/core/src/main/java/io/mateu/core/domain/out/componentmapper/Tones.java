package io.mateu.core.domain.out.componentmapper;

import io.mateu.uidl.data.StatusType;
import io.mateu.uidl.interfaces.ToneSupplier;
import java.util.Locale;

/**
 * The tones a page gives to its key figures and tabs ({@link ToneSupplier}), as the wire says them.
 */
public final class Tones {

  /** The tone of {@code name}: info, success, warning or danger; {@code null} for none. */
  public static String of(Object page, String name) {
    if (!(page instanceof ToneSupplier supplier)) {
      return null;
    }
    var tone = supplier.toneOf(name);
    return tone == null || tone == StatusType.NONE ? null : tone.name().toLowerCase(Locale.ROOT);
  }

  /** The tone of a tab: asked by its key, then by its label. */
  static String ofTab(Object page, String key, String label) {
    var tone = key == null || key.isBlank() ? null : of(page, key);
    return tone != null ? tone : of(page, label);
  }

  private Tones() {}
}
