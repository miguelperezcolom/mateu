package io.mateu.core.infra.declarative;

import static io.mateu.core.domain.act.FieldCrudActionRunner.getViewModelClass;
import static io.mateu.core.domain.out.componentmapper.DrawnFields.isDrawn;
import static io.mateu.core.domain.out.componentmapper.DrawnFields.isForm;
import static io.mateu.core.domain.out.componentmapper.DrawnFields.isList;
import static io.mateu.core.infra.reflection.read.AllEditableFieldsProvider.getAllEditableFields;
import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;
import static io.mateu.core.infra.reflection.read.ValueProvider.getValue;
import static io.mateu.core.infra.reflection.read.ValueProvider.getValueOrNewInstance;
import static io.mateu.uidl.reflection.GenericClassProvider.getGenericClass;

import io.mateu.core.application.security.ActionMethods;
import io.mateu.core.domain.ComponentState;
import io.mateu.core.domain.out.componentmapper.NestedPrefixes;
import io.mateu.core.infra.declarative.orchestrators.crud.DataLayer;
import io.mateu.core.infra.declarative.orchestrators.wizard.Wizard;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.Lookup;
import io.mateu.uidl.annotations.Searchable;
import io.mateu.uidl.fluent.Action;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.LookupLabelSupplier;
import io.mateu.uidl.interfaces.LookupOptionsSupplier;
import io.mateu.uidl.interfaces.MateuInstanceFactory;
import io.mateu.uidl.interfaces.Selector;
import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * The {@code @Lookup} and {@code @Searchable} fields of a view's nested forms. Such a field asks
 * for its options with its whole id ({@code search-supplier-address-city}): the view declares those
 * actions, and answers them for the fields it draws for the caller.
 */
public final class NestedLookups {

  /** As far as a view's nested forms are walked for their other actions. */
  private static final int MAX_FORMS = 7;

  /**
   * The field an id names.
   *
   * @param id its id in the view: {@code supplier-city}
   * @param owner the nested object holding it (or holding the list it is a column of)
   * @param name its id within the owner: {@code city}, or {@code lines-product} for a column
   */
  public record Target(Object view, String id, Object owner, Field field, String name) {

    /** The nested object's own options, or else the view's. */
    public LookupOptionsSupplier optionsSupplier() {
      var own = DataLayer.getLookupOptionsSupplier(owner, field);
      return own != null ? own : DataLayer.getLookupOptionsSupplier(view, field);
    }

    /** The name the options are asked for by: the view's own supplier is given the whole id. */
    public String askedFor() {
      return DataLayer.getLookupOptionsSupplier(owner, field) != null ? name : id;
    }

    public LookupLabelSupplier labelSupplier() {
      return DataLayer.getLookupLabelSupplier(owner, field);
    }

    /** Its selector, which writes what is picked to this field. */
    public Selector selector() {
      return DataLayer.getSelector(owner, field).withFieldId(id);
    }

    public boolean isColumn() {
      return !name.equals(field.getName());
    }
  }

  /**
   * Given each nested form drawn: its prefix, its class, what it holds (or null) and its fields.
   */
  private interface Visitor {
    void form(String prefix, Class<?> type, Object holder, List<Field> drawn);
  }

  /** The actions the lookups of {@code view}'s nested forms dispatch. */
  public static List<Action> actions(Object view, HttpRequest httpRequest) {
    var actions = new ArrayList<Action>();
    walk(
        view,
        httpRequest,
        (prefix, type, holder, drawn) -> add(actions, prefix, drawn, httpRequest));
    return actions;
  }

  /** Each {@code @Lookup} field of {@code view}'s nested forms that holds something to label. */
  public static void forEachLookupValue(
      Object view, HttpRequest httpRequest, TriConsumer<String, Object, Field> consumer) {
    walk(
        view,
        httpRequest,
        (prefix, type, holder, drawn) -> {
          if (holder != null) {
            drawn.stream()
                .filter(NestedLookups::isLookup)
                .forEach(field -> consumer.accept(prefix, holder, field));
          }
        });
  }

  /** What is told of a lookup: the prefix of its form, the object holding it and its field. */
  public interface TriConsumer<A, B, C> {
    void accept(A a, B b, C c);
  }

  private static void walk(Object view, HttpRequest httpRequest, Visitor visitor) {
    // a wizard draws the step it is on, by the ids its fields have in it
    var form = view instanceof Wizard wizard ? wizard.getStep() : view;
    var type = form instanceof Class<?> c ? c : form.getClass();
    collect(
        "",
        type,
        form == type ? null : form,
        List.<Class<?>>of(type),
        hiddenIn(type, httpRequest),
        httpRequest,
        visitor);
  }

  private static void collect(
      String prefix,
      Class<?> type,
      Object holder,
      List<Class<?>> holders,
      Set<String> hidden,
      HttpRequest httpRequest,
      Visitor visitor) {
    if (!prefix.isEmpty()) {
      visitor.form(
          prefix,
          type,
          holder,
          getAllEditableFields(type).stream()
              .filter(field -> isDrawn(field, type, holder, hidden, httpRequest))
              .toList());
    }
    for (var field : getAllEditableFields(type)) {
      // only a form is read: what a component's field holds may do something when it is asked
      if (!isForm(field, field.getType())) {
        continue;
      }
      var value = holder == null ? null : getValue(field, holder);
      var formType = value != null ? value.getClass() : field.getType();
      if (holders.size() <= MAX_FORMS
          && isForm(field, formType)
          && !holders.contains(formType)
          && isDrawn(field, type, holder, hidden, httpRequest)) {
        collect(
            NestedPrefixes.child(prefix, field.getName()),
            formType,
            value,
            Stream.concat(holders.stream(), Stream.of(formType)).toList(),
            hiddenBelow(hidden, field, formType, httpRequest),
            httpRequest,
            visitor);
      }
    }
  }

  private static void add(
      List<Action> actions, String prefix, List<Field> fields, HttpRequest httpRequest) {
    fields.stream()
        .filter(field -> hasLookupColumns(field, httpRequest))
        .forEach(field -> add(actions, "search-" + prefix + field.getName() + "-*"));
    fields.stream()
        .filter(NestedLookups::isLookup)
        .filter(field -> !MetaAnnotations.find(field, Lookup.class).bubble())
        .forEach(field -> add(actions, "search-" + prefix + field.getName()));
    for (var kind : List.of("code-", "codesearch-")) {
      fields.stream()
          .filter(NestedLookups::isSearchable)
          .filter(field -> !MetaAnnotations.find(field, Searchable.class).bubble())
          .forEach(field -> add(actions, kind + prefix + field.getName()));
    }
  }

  private static void add(List<Action> actions, String id) {
    actions.add(Action.builder().id(id).build());
  }

  /** Whether {@code id} can only be of a nested form: its first name is no list of the view's. */
  public static boolean isNested(Object instance, String id, HttpRequest httpRequest) {
    var dash = id.indexOf('-');
    if (dash < 0) {
      return false;
    }
    var first = named(getViewModelClass(instance, httpRequest), id.substring(0, dash));
    return first == null || !List.class.isAssignableFrom(first.getType());
  }

  /**
   * The lookup field {@code id} names, in the view as the request's state fills it. Refused when no
   * nested form drawn for the caller has it.
   */
  public static Target find(Object instance, String id, HttpRequest httpRequest) {
    var view = viewOf(instance, httpRequest);
    var path = id.split("-");
    Object owner = view;
    var holders = new ArrayList<Class<?>>(List.of(view.getClass()));
    var hidden = hiddenIn(view.getClass(), httpRequest);
    for (int i = 0; i < path.length; i++) {
      var type = owner.getClass();
      var field = named(type, path[i]);
      if (field == null || !isDrawn(field, type, owner, hidden, httpRequest)) {
        throw ActionMethods.noSuchAction(view.getClass(), id);
      }
      var left = path.length - 1 - i;
      if (left == 0 && i > 0 && (isLookup(field) || isSearchable(field))) {
        return new Target(view, id, owner, field, path[i]);
      }
      if (left == 1 && i > 0 && isList(field)) {
        var column = column(field, path[i + 1], httpRequest);
        if (column != null) {
          return new Target(view, id, owner, column, path[i] + "-" + path[i + 1]);
        }
      }
      if (!isForm(field, field.getType())) {
        throw ActionMethods.noSuchAction(view.getClass(), id);
      }
      var value = getValue(field, owner);
      var formType = value != null ? value.getClass() : field.getType();
      if (left == 0
          || holders.size() > MAX_FORMS
          || !isForm(field, formType)
          || holders.contains(formType)
          || (value == null && Modifier.isAbstract(formType.getModifiers()))) {
        throw ActionMethods.noSuchAction(view.getClass(), id);
      }
      owner = value != null ? value : getValueOrNewInstance(field, owner, httpRequest);
      holders.add(formType);
      hidden = hiddenBelow(hidden, field, formType, httpRequest);
    }
    throw ActionMethods.noSuchAction(view.getClass(), id);
  }

  /** The object the form on screen edits: a wizard's step, a crud's record, or the view itself. */
  private static Object viewOf(Object instance, HttpRequest httpRequest) {
    if (instance instanceof Wizard wizard && !(wizard.getStep() instanceof Class)) {
      return wizard.getStep();
    }
    var type = getViewModelClass(instance, httpRequest);
    if (type.isInstance(instance)) {
      return instance;
    }
    var state = httpRequest.runActionRq().componentState();
    return MateuInstanceFactory.newInstance(type, state == null ? Map.of() : state, httpRequest);
  }

  private static Field named(Class<?> type, String name) {
    return getAllEditableFields(type).stream()
        .filter(field -> field.getName().equals(name))
        .findFirst()
        .orElse(null);
  }

  /** The fields of a view or of a form that a layout file hides from the caller. */
  private static Set<String> hiddenIn(Class<?> type, HttpRequest httpRequest) {
    return ComponentState.hiddenOf(type, httpRequest);
  }

  /** The same of the form {@code field} holds, which the file of what holds it may name too. */
  private static Set<String> hiddenBelow(
      Set<String> above, Field field, Class<?> type, HttpRequest httpRequest) {
    var prefix = field.getName() + "-";
    return Stream.concat(
            above.stream()
                .filter(name -> name.startsWith(prefix))
                .map(name -> name.substring(prefix.length())),
            hiddenIn(type, httpRequest).stream())
        .collect(Collectors.toSet());
  }

  private static boolean isLookup(Field field) {
    return MetaAnnotations.isPresent(field, Lookup.class);
  }

  private static boolean isSearchable(Field field) {
    return MetaAnnotations.isPresent(field, Searchable.class);
  }

  private static boolean hasLookupColumns(Field field, HttpRequest httpRequest) {
    return isList(field)
        && getAllFields(getGenericClass(field, List.class, "E")).stream()
            .anyMatch(
                column -> isLookup(column) && column(field, column.getName(), httpRequest) != null);
  }

  private static Field column(Field list, String name, HttpRequest httpRequest) {
    var rowType = getGenericClass(list, List.class, "E");
    return getAllFields(rowType).stream()
        .filter(field -> field.getName().equals(name) && (isLookup(field) || isSearchable(field)))
        .filter(field -> isDrawn(field, rowType, null, hiddenIn(rowType, httpRequest), httpRequest))
        .findFirst()
        .orElse(null);
  }

  private NestedLookups() {}
}
