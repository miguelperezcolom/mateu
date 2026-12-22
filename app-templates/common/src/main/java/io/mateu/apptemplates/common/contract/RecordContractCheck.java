package io.mateu.apptemplates.common.contract;

import java.lang.reflect.RecordComponent;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;

/**
 * Keeps a template's Java records and its contract in step: the record a port carries has exactly
 * the fields the contract names (secret fields excepted — they are written, never read). A
 * template's test runs it over every resource, so adding a field to one side only fails the build.
 */
public final class RecordContractCheck {

  private RecordContractCheck() {}

  public static List<String> problems(AppTemplateContract contract, Map<String, Class<?>> types) {
    var problems = new ArrayList<String>();
    for (var resource : contract.resources()) {
      var type = types.get(resource.name());
      if (type == null) {
        problems.add(resource.name() + ": no Java record");
        continue;
      }
      problems.addAll(compare(resource.name(), type, resource.fields()));
    }
    types.keySet().stream()
        .filter(name -> contract.resource(name).isEmpty())
        .forEach(name -> problems.add(name + ": a Java record for a resource the contract lacks"));
    return problems;
  }

  public static List<String> compare(String where, Class<?> type, Map<String, FieldSpec> fields) {
    var problems = new ArrayList<String>();
    if (!type.isRecord()) {
      problems.add(where + ": " + type.getSimpleName() + " is not a record");
      return problems;
    }
    var javaNames = new TreeSet<String>();
    for (RecordComponent c : type.getRecordComponents()) {
      javaNames.add(c.getName());
    }
    var contractNames = new TreeSet<String>();
    fields.forEach((name, f) -> {
      if (!f.secret()) {
        contractNames.add(name);
      }
    });
    for (var name : contractNames) {
      if (!javaNames.contains(name)) {
        problems.add(where + ": the contract field " + name + " is missing from " + type.getSimpleName());
      }
    }
    for (var name : javaNames) {
      if (!contractNames.contains(name)) {
        problems.add(where + ": " + type.getSimpleName() + "." + name + " is not in the contract");
      }
    }
    return problems;
  }
}
