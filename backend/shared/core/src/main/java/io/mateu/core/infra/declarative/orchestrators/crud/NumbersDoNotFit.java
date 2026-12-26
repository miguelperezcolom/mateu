package io.mateu.core.infra.declarative.orchestrators.crud;

import io.mateu.core.domain.out.fragmentmapper.mappers.ServerConstraintCheck;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Numbers that the fields they were typed for can't hold: nothing is saved in their place. */
@io.mateu.uidl.annotations.Internal
public class NumbersDoNotFit extends NotSaved {

  private final transient Map<String, String> fieldErrors;

  /**
   * @param violations "Label: message" for each number, as the server's constraint check words them
   * @param fieldErrors the id of each field to its first message
   */
  public NumbersDoNotFit(List<String> violations, Map<String, String> fieldErrors) {
    super(ServerConstraintCheck.TITLE, ServerConstraintCheck.describe(violations));
    this.fieldErrors = new LinkedHashMap<>(fieldErrors);
  }

  public Map<String, String> fieldErrors() {
    return fieldErrors;
  }
}
