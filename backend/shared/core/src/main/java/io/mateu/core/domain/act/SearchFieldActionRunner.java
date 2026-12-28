package io.mateu.core.domain.act;

import static io.mateu.core.domain.act.FieldCrudActionRunner.getViewModelClass;
import static io.mateu.core.infra.declarative.orchestrators.crud.DataLayer.getLookupOptionsSupplier;
import static io.mateu.core.infra.reflection.read.FieldByNameProvider.getFieldByName;
import static io.mateu.uidl.reflection.GenericClassProvider.getGenericClass;

import io.mateu.core.application.runaction.RunActionCommand;
import io.mateu.core.application.security.ActionMethods;
import io.mateu.core.infra.declarative.NestedLookups;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.Lookup;
import io.mateu.uidl.data.Data;
import io.mateu.uidl.data.Pageable;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.LookupOptionsSupplier;
import jakarta.inject.Named;
import jakarta.inject.Singleton;
import java.lang.reflect.Field;
import java.lang.reflect.ParameterizedType;
import java.util.List;
import java.util.Map;
import reactor.core.publisher.Flux;

@Named
@Singleton
public class SearchFieldActionRunner implements ActionRunner {

  @Override
  public int priority() {
    return 100;
  }

  @Override
  public boolean supports(Object instance, String actionId, HttpRequest httpRequest) {
    // Wizards resolve search-<field> against the CURRENT STEP through their own dispatcher
    // (WizardActionDispatcher → WizardLookupHandler); claiming the action here made @Lookup
    // fields inside wizard steps unreachable (the field was looked up on the wizard itself).
    if (instance instanceof io.mateu.core.infra.declarative.orchestrators.wizard.Wizard) {
      return false;
    }
    return actionId != null && actionId.startsWith("search-");
  }

  @Override
  public Flux<?> run(Object instance, RunActionCommand command) {
    var actionId = command.actionId();
    if (actionId.startsWith("search-")) {
      var httpRequest = command.httpRequest();
      // search-field-childfield (nested/inline grid) or search-field (plain @Lookup field).
      String fieldName = actionId.substring("search-".length());
      var target = parseSearchTarget(fieldName);
      var askedFor = fieldName;
      LookupOptionsSupplier optionsSupplier = null;
      Lookup fkAnnotation = null;
      if (NestedLookups.isNested(instance, fieldName, httpRequest)) {
        var nested = NestedLookups.find(instance, fieldName, httpRequest);
        optionsSupplier = nested.optionsSupplier();
        askedFor = nested.askedFor();
      } else if (target.child() != null) {
        var parentFieldName = target.parent();
        var childFieldName = target.child();
        var viewModelClass = getViewModelClass(instance, httpRequest);
        var parentField = getFieldByName(viewModelClass, parentFieldName);
        ActionMethods.checkFieldVisible(parentField, viewModelClass, httpRequest);
        var rowClass =
            getGenericClass((ParameterizedType) parentField.getGenericType(), List.class, "E");
        var childField = getFieldByName(rowClass, childFieldName);
        ActionMethods.checkFieldVisible(childField, rowClass, httpRequest);
        optionsSupplier = getLookupOptionsSupplier(instance, childField);
      } else {
        var field = lookupField(instance, fieldName, httpRequest);
        ActionMethods.checkFieldVisible(field, instance.getClass(), httpRequest);
        optionsSupplier = getLookupOptionsSupplier(instance, field);
      }

      if (optionsSupplier == null) {
        throw new RuntimeException("no lookup options supplier found for field " + fieldName);
      }

      Pageable pageable = pageableOf(httpRequest);
      var cleanSearchText = searchTextOf(httpRequest).toLowerCase();

      var listingData = optionsSupplier.search(askedFor, cleanSearchText, pageable, httpRequest);
      if (listingData == null || listingData.page() == null) {
        throw new RuntimeException(
            "no data returned when searching for " + fieldName + " with " + cleanSearchText + "");
      }

      return Flux.just(new Data(Map.of(fieldName, listingData.page())));
    }
    return null;
  }

  /** The page asked for; the first one when the search arrives with no parameters. */
  public static Pageable pageableOf(HttpRequest httpRequest) {
    var pageable = httpRequest.getParameters(Pageable.class);
    return pageable != null ? pageable : new Pageable(0, 100, List.of());
  }

  /** The text searched for; none when the search arrives with no parameters. */
  public static String searchTextOf(HttpRequest httpRequest) {
    var parameters = httpRequest.runActionRq().parameters();
    var searchText = parameters == null ? null : (String) parameters.get("searchText");
    return searchText == null ? "" : searchText;
  }

  /**
   * The {@code @Lookup} field a plain {@code search-<field>} names: the view model's, or — when the
   * view model has no lookup of that name — the listing's filters' ({@link
   * io.mateu.uidl.interfaces.Filterable#filtersClass()}). A {@code @Lookup} filter announces the
   * same search as a form field does, and the listing answering it is the crud itself, whose view
   * model knows nothing of its filters: the search failed and the filter's options never came.
   */
  static Field lookupField(Object instance, String fieldName, HttpRequest httpRequest) {
    var field = getFieldByName(getViewModelClass(instance, httpRequest), fieldName);
    if (field != null && MetaAnnotations.isPresent(field, Lookup.class)) {
      return field;
    }
    if (instance instanceof io.mateu.uidl.interfaces.Filterable<?> filterable) {
      var filtersClass = filterable.filtersClass();
      var filter = filtersClass == null ? null : getFieldByName(filtersClass, fieldName);
      if (filter != null && MetaAnnotations.isPresent(filter, Lookup.class)) {
        return filter;
      }
    }
    return field;
  }

  /**
   * Splits a {@code search-} action target (the id with the {@code search-} prefix already removed)
   * into the parent field and, for a nested/inline-grid column search, its child column. The child
   * (column) is always a bare Java identifier with no dash, so we split on the <b>last</b> dash:
   * this stays correct even when the parent grid field id carries a prefix that itself contains
   * dashes. A target with no dash is a plain {@code @Lookup} field ({@code child == null}).
   */
  static SearchTarget parseSearchTarget(String target) {
    if (target.contains("-")) {
      int cut = target.lastIndexOf('-');
      return new SearchTarget(target.substring(0, cut), target.substring(cut + 1));
    }
    return new SearchTarget(target, null);
  }

  // public: micronaut's @Import(annotated = "*") picks up nested types as beans, and the
  // generated bean definition must be able to access the canonical constructor
  public record SearchTarget(String parent, String child) {}
}
