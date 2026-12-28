package io.mateu.core.infra.declarative.orchestrators.crud;

import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;

import io.mateu.core.domain.FieldAccess;
import io.mateu.core.infra.declarative.NestedLookups;
import io.mateu.core.infra.declarative.orchestrators.wizard.Wizard;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.Internal;
import io.mateu.uidl.annotations.Lookup;
import io.mateu.uidl.annotations.Searchable;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.LookupLabelSupplier;
import io.mateu.uidl.interfaces.LookupOptionsSupplier;
import io.mateu.uidl.interfaces.Selector;
import java.lang.reflect.Field;
import java.util.HashMap;

@Internal
public class DataLayer {

  public static HttpRequest addData(Object item, HttpRequest httpRequest) {
    if (item == null) {
      return httpRequest;
    }
    var data = createData(item, httpRequest);
    httpRequest.setAttribute("data", data);
    return httpRequest;
  }

  public static HashMap<String, Object> createData(Object item, HttpRequest httpRequest) {
    var data = new HashMap<String, Object>();
    // what the caller may not read has neither a value nor a label here, as in the state
    var hidden = io.mateu.core.domain.ComponentState.hiddenOf(item, httpRequest);
    var fields =
        getAllFields(item.getClass()).stream()
            .filter(field -> FieldAccess.mayRead(item, field, httpRequest))
            // nor does what the page's layout hides, whole or one level down (an object it holds)
            .filter(
                field ->
                    hidden.stream()
                        .noneMatch(
                            name ->
                                name.equals(field.getName())
                                    || name.startsWith(field.getName() + "-")))
            .toList();
    if (item instanceof LookupLabelSupplier labelSupplier) {
      fields.stream()
          // a @Searchable field is labelled below, by its own label supplier
          .filter(field -> !MetaAnnotations.isPresent(field, Searchable.class))
          .forEach(
              field ->
                  LookupFieldDataWriter.writeField(field, item, labelSupplier, data, httpRequest));
    }
    fields.stream()
        .filter(field -> MetaAnnotations.isPresent(field, Lookup.class))
        .forEach(
            field ->
                LookupFieldDataWriter.writeField(
                    field, item, getLookupLabelSupplier(item, field), data, httpRequest));
    // @Searchable: the label of the id (f-label) or, multi-valued, of each id (f-labels)
    fields.stream()
        .filter(field -> MetaAnnotations.isPresent(field, Searchable.class))
        .filter(field -> !MetaAnnotations.isPresent(field, Lookup.class))
        .forEach(field -> SearchableValues.writeData(field, item, data, httpRequest));
    writeNestedLookups(item, data, httpRequest);
    return data;
  }

  /** The labels of the lookups of nested forms, by the ids their fields have in the page. */
  private static void writeNestedLookups(
      Object item, HashMap<String, Object> data, HttpRequest httpRequest) {
    // a wizard draws the step it is on, by the ids its fields have in it
    var view = item instanceof Wizard wizard ? wizard.getStep() : item;
    if (view instanceof Class<?>) {
      return;
    }
    NestedLookups.forEachLookupValue(
        view,
        httpRequest,
        (prefix, owner, field) -> {
          var labels = getLookupLabelSupplier(owner, field);
          // as with the options: the nested object's own labels, or else the view's
          if (labels == null && view instanceof LookupLabelSupplier own) {
            labels = (name, id, request) -> own.label(prefix + name, id, request);
          }
          // with nothing to call it by it gets no data: the control shows the id as it is
          if (labels == null) {
            return;
          }
          var written = new HashMap<String, Object>();
          LookupFieldDataWriter.writeField(field, owner, labels, written, httpRequest);
          written.forEach((key, value) -> data.put(prefix + key, value));
        });
  }

  public static LookupLabelSupplier getLookupLabelSupplier(Object instance, Field field) {
    return LookupSupplierResolver.getLookupLabelSupplier(instance, field);
  }

  public static Selector getSelector(Object instance, Field field) {
    return LookupSupplierResolver.getSelector(instance, field).withFieldId(field.getName());
  }

  public static LookupOptionsSupplier getLookupOptionsSupplier(Object instance, Field field) {
    return LookupSupplierResolver.getLookupOptionsSupplier(instance, field);
  }
}
