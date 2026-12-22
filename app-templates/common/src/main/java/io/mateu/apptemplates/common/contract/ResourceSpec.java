package io.mateu.apptemplates.common.contract;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/** One collection of the contract and the operations, actions and children it offers. */
@JsonIgnoreProperties(ignoreUnknown = true)
public record ResourceSpec(
    String name,
    String entity,
    String title,
    String description,
    String key,
    Map<String, FieldSpec> fields,
    Map<String, FieldSpec> params,
    List<String> operations,
    AccessSpec access,
    Map<String, AccessSpec> operationAccess,
    boolean scopedToCaller,
    List<ActionSpec> actions,
    List<ChildSpec> children) {

  public ResourceSpec {
    fields = fields == null ? Map.of() : fields;
    params = params == null ? Map.of() : params;
    operations = operations == null ? List.of() : List.copyOf(operations);
    operationAccess = operationAccess == null ? Map.of() : operationAccess;
    actions = actions == null ? List.of() : List.copyOf(actions);
    children = children == null ? List.of() : List.copyOf(children);
  }

  public boolean offers(String operation) {
    return operations.contains(operation);
  }

  public Optional<ActionSpec> action(String name) {
    return actions.stream().filter(a -> a.name().equals(name)).findFirst();
  }

  public Optional<ChildSpec> child(String name) {
    return children.stream().filter(c -> c.name().equals(name)).findFirst();
  }

  /** The rule for an operation: its own, else the resource's. */
  public AccessSpec accessFor(String operation) {
    return operationAccess.getOrDefault(operation, access);
  }
}
