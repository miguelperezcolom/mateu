package io.mateu.apptemplates.common.settings;

import com.fasterxml.jackson.annotation.JsonProperty;
import io.mateu.uidl.interfaces.Identifiable;
import java.util.List;

/**
 * The EFFECTIVE value of one setting at a level (contract resource {@code settings}, param {@code
 * scope}) and where it comes from: {@code source} is the level that sets it, {@code setHere} says
 * whether that is the level asked for, {@code overrides} is the value the override hides.
 */
public record Setting(
    String key,
    String label,
    String group,
    ValueType valueType,
    List<String> choices,
    String value,
    String source,
    String sourceLabel,
    boolean setHere,
    String overrides)
    implements Identifiable {

  public enum ValueType {
    string,
    integer,
    @JsonProperty("boolean")
    bool,
    choice
  }

  @Override
  public String id() {
    return key;
  }

  /** "Set here — overrides Organization · Northwind: 30" / "Inherited from Team · Platform". */
  public String origin() {
    if (setHere) {
      return overrides == null ? "Set here" : "Set here — overrides " + overrides;
    }
    return sourceLabel == null ? "Not set" : "Inherited from " + sourceLabel;
  }
}
