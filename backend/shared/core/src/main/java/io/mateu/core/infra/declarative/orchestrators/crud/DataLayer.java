package io.mateu.core.infra.declarative.orchestrators.crud;

import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;

import io.mateu.core.domain.FieldAccess;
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
    return data;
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
