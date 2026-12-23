package io.mateu.core.domain.out.componentmapper;

import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;

import io.mateu.core.domain.FeatureFlagGate;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.Humanizer;
import io.mateu.uidl.annotations.Subresource;
import io.mateu.uidl.annotations.Tab;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Pair;
import java.lang.annotation.Annotation;
import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.extern.slf4j.Slf4j;

/**
 * {@code @Subresource}: a record's sub-listings, placed in its tabs (several stacked in one tab),
 * given the parent as context, lazy by default and counted on the tab when eager.
 */
@Slf4j
final class Subresources {

  /** Request attribute: the tab being rendered, so a sub-resource can tell what it repeats. */
  static final String CURRENT_TAB = "_subresourceTab";

  /** The tab being rendered: its label and how many sub-resources it holds. */
  record CurrentTab(String label, int subresources, int fields) {}

  private Subresources() {}

  static boolean isSubresource(Field field) {
    return MetaAnnotations.isPresent(field, Subresource.class);
  }

  static Subresource of(Field field) {
    return MetaAnnotations.find(field, Subresource.class);
  }

  /**
   * Moves every {@code @Subresource} field (one that does not open a {@code @Tab} of its own) into
   * the tab it names — an existing one matched by key or label, else a new one at the end — after
   * that tab's own fields, in {@code order}. A sub-resource whose {@code show} flag is off is left
   * out.
   */
  static void place(
      List<Pair<Tab, List<Field>>> fieldsPerTab, List<Field> noTabFields, HttpRequest httpRequest) {
    var moved = new ArrayList<Field>();
    noTabFields.removeIf(field -> movable(field) && moved.add(field));
    for (var pair : fieldsPerTab) {
      pair.second().removeIf(field -> movable(field) && moved.add(field));
    }
    if (moved.isEmpty()) {
      return;
    }
    moved.removeIf(field -> !FeatureFlagGate.shows(of(field).show(), httpRequest));
    // tabs open in declaration order; inside a tab, sub-resources follow their `order`
    var byTab = new LinkedHashMap<String, List<Field>>();
    for (var field : moved) {
      var spec = of(field).tab().isBlank() ? field.getName() : of(field).tab();
      byTab.computeIfAbsent(spec, key -> new ArrayList<>()).add(field);
    }
    for (var entry : byTab.entrySet()) {
      var spec = entry.getKey();
      var fields = entry.getValue();
      fields.sort(Comparator.comparingInt(field -> of(field).order()));
      var target = findTab(fieldsPerTab, spec);
      if (target == null) {
        target =
            new Pair<>(
                new SyntheticTab(label(spec), Humanizer.toKebabCase(spec)), new ArrayList<>());
        fieldsPerTab.add(target);
      }
      target.second().addAll(fields);
    }
  }

  private static boolean movable(Field field) {
    return isSubresource(field) && !MetaAnnotations.isPresent(field, Tab.class);
  }

  private static Pair<Tab, List<Field>> findTab(List<Pair<Tab, List<Field>>> tabs, String spec) {
    for (var pair : tabs) {
      var tab = pair.first();
      if (spec.equalsIgnoreCase(tab.key())
          || spec.equalsIgnoreCase(FormTabArranger.getTabName(pair))
          || label(spec).equalsIgnoreCase(FormTabArranger.getTabName(pair))) {
        return pair;
      }
    }
    return null;
  }

  private static String label(String spec) {
    return Humanizer.toUpperCaseFirst(spec.replace('-', ' '));
  }

  /** How many sub-resources a tab's fields hold. */
  static int count(List<Field> fields) {
    return (int) fields.stream().filter(Subresources::isSubresource).count();
  }

  /**
   * The tab badge for its EAGER sub-resources: their rows summed, or {@code null} when the tab has
   * none (or none could be counted).
   */
  static String badge(List<Field> fields, Object host, HttpRequest httpRequest) {
    long total = 0;
    var counted = false;
    for (var field : fields) {
      if (!isSubresource(field) || of(field).load() != Subresource.Load.EAGER) {
        continue;
      }
      var rows = rows(field, host, httpRequest);
      if (rows != null) {
        total += rows;
        counted = true;
      }
    }
    return counted ? String.valueOf(total) : null;
  }

  /** The rows an eager sub-listing has for this parent, or {@code null} when it cannot tell. */
  static Long rows(Field field, Object host, HttpRequest httpRequest) {
    try {
      var factory =
          io.mateu.uidl.di.MateuBeanProvider.getSingletonBean(
              io.mateu.uidl.interfaces.InstanceFactory.class);
      var listing =
          factory.newInstance(field.getType(), context(field, host, httpRequest), httpRequest);
      if (listing instanceof io.mateu.uidl.interfaces.Listing<?> l) {
        var data =
            l.search(
                new io.mateu.uidl.data.SearchRequest(
                    "", null, List.of(), new io.mateu.uidl.data.Pageable(0, 1, List.of())),
                httpRequest);
        return data != null && data.page() != null ? data.page().totalElements() : null;
      }
    } catch (Throwable t) {
      log.debug("@Subresource {}: no count ({})", field.getName(), t.toString());
    }
    return null;
  }

  /**
   * In an embedded list's state: its page gave it a parent and that parent is empty, so it shows no
   * rows and its store is not asked, to read or to write ({@link #NOT_STORED} on a record not
   * stored yet).
   */
  static final String NO_PARENT_MARKER = "_noParent";

  /** The list is about a record not stored yet. */
  static final String NOT_STORED = "new";

  /**
   * What the list {@code field} says of a parent it does not have: null when it has one, when its
   * page gives it none (a list of its own), and when the user can still choose it. The parents a
   * page gives: its fields named as one of the list's own, and the {@code context} pairs. They
   * count on a record the framework draws; on another page, only those the user cannot edit. {@code
   * given}: what the list starts with (its context, and what the page's code set on it).
   */
  static Object noParent(
      Field field, Object host, Map<String, Object> given, HttpRequest httpRequest) {
    return noParent(field.getType(), field, host, given, httpRequest);
  }

  /** The same, for a list the page's own code built: it is about what is on screen. */
  static Object noParent(Object list, Map<String, Object> given, HttpRequest httpRequest) {
    if (httpRequest == null) {
      return null;
    }
    var record = httpRequest.getAttribute(EmbeddedOrchestratorFieldBuilder.ON_SCREEN);
    var host = record != null ? record : httpRequest.getAttribute("selectedItem");
    if (host == null) {
      host = httpRequest.getAttribute(io.mateu.core.domain.RoutedView.ATTRIBUTE);
    }
    return noParent(list.getClass(), null, host, given, httpRequest);
  }

  private static Object noParent(
      Class<?> list, Field field, Object host, Map<String, Object> given, HttpRequest httpRequest) {
    if (host == null || host instanceof Class || httpRequest == null) {
      return null;
    }
    var own = new LinkedHashMap<String, Field>();
    for (var f : getAllFields(list)) {
      if (!Modifier.isStatic(f.getModifiers())
          && !io.mateu.core.application.security.WireTypes.isFramework(f.getDeclaringClass())) {
        own.put(f.getName(), f);
      }
    }
    var hostFields = new LinkedHashMap<String, Field>();
    for (var f : getAllFields(host.getClass())) {
      if (!Modifier.isStatic(f.getModifiers())) {
        hostFields.putIfAbsent(f.getName(), f);
      }
    }
    var parents = new LinkedHashMap<String, Field>();
    hostFields.forEach(
        (name, f) -> {
          if (!f.equals(field) && own.containsKey(name)) {
            parents.put(name, f);
          }
        });
    var explicit = new java.util.ArrayList<String>();
    if (field != null && isSubresource(field)) {
      for (var binding : of(field).context()) {
        var parts = binding.split("=", 2);
        var target = parts[0].trim();
        parents.put(target, hostFields.get(parts.length > 1 ? parts[1].trim() : target));
        explicit.add(target);
      }
    }
    // a context names the parents: what else the page says under a name of the list's is a filter,
    // not one
    if (!explicit.isEmpty()) {
      parents.keySet().retainAll(explicit);
    }
    if (parents.isEmpty()) {
      return null;
    }
    var creation =
        httpRequest.getAttribute(
            io.mateu.core.domain.out.fragmentmapper.mappers.ValidationMapper.FOR_CREATION_FORM);
    var isNew = Boolean.TRUE.equals(creation);
    var stored =
        !isNew
            && (creation != null
                || httpRequest.getAttribute(EmbeddedOrchestratorFieldBuilder.ON_SCREEN) == host
                || httpRequest.getAttribute(EmbeddedOrchestratorFieldBuilder.RECORD_ATTRIBUTE)
                    != null);
    var path = new java.util.HashSet<String>();
    if (httpRequest.runActionRq() != null) {
      io.mateu.core.application.runaction.RouteChains.chainOf(
              httpRequest.runActionRq().route(), httpRequest)
          .forEach(link -> path.addAll(link.pathParams().keySet()));
    }
    // a primitive nobody set is its type's default: a real 0 when the route or the store gave it
    java.util.function.Predicate<String> empty =
        name -> {
          var value = given.get(name);
          var source = parents.get(name);
          return value == null
              || String.valueOf(value).isEmpty()
              || (source != null
                  && source.getType().isPrimitive()
                  && value instanceof Number number
                  && number.doubleValue() == 0
                  && !path.contains(source.getName())
                  && !stored);
        };
    // a record not stored yet has nothing to give what a context names, even when another field
    // says something
    if (isNew && explicit.stream().anyMatch(empty)) {
      return NOT_STORED;
    }
    var wholePage =
        MetaAnnotations.isPresent(host.getClass(), io.mateu.uidl.annotations.ReadOnly.class);
    if (field == null || !isSubresource(field)) {
      // a list the page's code builds has no context to say which field its parent goes in: it has
      // one when it was handed what is on screen and the user cannot have typed (the route; a
      // stored record; of a page, or of a record rebuilt from the request, what they cannot edit)
      var isRebuilt = httpRequest.getAttribute(EmbeddedOrchestratorFieldBuilder.ON_SCREEN) == host;
      var onScreen = new java.util.HashSet<String>();
      if (httpRequest.runActionRq() != null) {
        io.mateu.core.application.runaction.RouteChains.chainOf(
                httpRequest.runActionRq().route(), httpRequest)
            .forEach(link -> link.pathParams().values().forEach(v -> onScreen.add(textOf(v))));
      }
      hostFields.forEach(
          (name, f) -> {
            if ((stored && !isRebuilt)
                || wholePage
                || isLocked(f)
                || (isRebuilt && name.equals("id"))) {
              onScreen.add(textOf(simpleValue(f, host)));
            }
          });
      onScreen.removeAll(NO_VALUE);
      if (own.keySet().stream().anyMatch(name -> onScreen.contains(textOf(given.get(name))))) {
        return null;
      }
      // ...and what the page says under the same name, and the list does not, was not handed over
      parents
          .entrySet()
          .removeIf(
              e ->
                  empty.test(e.getKey())
                      && !NO_VALUE.contains(textOf(simpleValue(e.getValue(), host))));
      if (parents.isEmpty()) {
        return null;
      }
    }
    var counts =
        parents.entrySet().stream()
            .anyMatch(
                e ->
                    isNew
                        || stored
                        || wholePage
                        || path.contains(e.getKey())
                        || (e.getValue() != null && isLocked(e.getValue())));
    return counts && parents.keySet().stream().allMatch(empty) ? (isNew ? NOT_STORED : true) : null;
  }

  /** What names nobody, as text. */
  private static final java.util.Set<String> NO_VALUE = java.util.Set.of("", "0", "false");

  private static String textOf(Object value) {
    return value == null ? "" : value instanceof Enum<?> e ? e.name() : String.valueOf(value);
  }

  private static boolean isLocked(Field field) {
    var hidden = MetaAnnotations.find(field, io.mateu.uidl.annotations.Hidden.class);
    return MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.ReadOnly.class)
        || MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.PlainText.class)
        || (hidden != null && hidden.value().isEmpty());
  }

  /**
   * The answer to {@code actionId} of a list with no parent (its state says so): a text for its
   * user, or null when the request is of no such list, or only draws it.
   */
  static String saidWithNoParent(Map<String, Object> state, String actionId) {
    var mark = state == null ? null : state.get(NO_PARENT_MARKER);
    if (mark == null || "false".equals(String.valueOf(mark)) || actionId == null) {
      return null;
    }
    return actionId.isEmpty() || "__load__".equals(actionId)
        ? null
        : NOT_STORED.equals(String.valueOf(mark))
            ? "Save the record first"
            : "There is no record to work on here.";
  }

  /**
   * The answer of a list with no parent, saying so again: what the server said when it drew the
   * list holds for its later requests, and the client keeps the state of the last answer.
   */
  @SuppressWarnings("unchecked")
  static io.mateu.dtos.UIIncrementDto stillWithNoParent(
      io.mateu.dtos.UIIncrementDto increment, HttpRequest httpRequest) {
    var rq = httpRequest == null ? null : httpRequest.runActionRq();
    var mark =
        rq == null || rq.componentState() == null
            ? null
            : rq.componentState().get(NO_PARENT_MARKER);
    if (mark == null
        || "false".equals(String.valueOf(mark))
        || increment == null
        || increment.fragments() == null) {
      return increment;
    }
    var fragments = new java.util.ArrayList<io.mateu.dtos.UIFragmentDto>();
    for (var fragment : increment.fragments()) {
      if (fragment != null
          && fragment.component() instanceof io.mateu.dtos.ServerSideComponentDto list
          && java.util.Objects.equals(list.serverSideType(), rq.serverSideType())) {
        var state = fragment.state() instanceof Map<?, ?> sent ? sent : list.initialData();
        var marked = new LinkedHashMap<String, Object>();
        if (state instanceof Map<?, ?> values) {
          marked.putAll((Map<String, Object>) values);
        }
        marked.put(NO_PARENT_MARKER, mark);
        fragment =
            fragment.state() instanceof Map<?, ?>
                ? fragment.withState(marked)
                : fragment.withComponent(list.withInitialData(marked));
      }
      fragments.add(fragment);
    }
    return increment.withFragments(fragments);
  }

  /**
   * The parent, as the sub-listing's context: the host route's path parameters, the host's simple
   * field values whose names the listing also has, and the explicit {@code context} bindings.
   */
  static Map<String, Object> context(Field field, Object host, HttpRequest httpRequest) {
    var context = new LinkedHashMap<String, Object>();
    var listingFields = new java.util.HashSet<String>();
    for (var f : getAllFields(field.getType())) {
      listingFields.add(f.getName());
    }
    if (httpRequest != null && httpRequest.runActionRq() != null) {
      io.mateu.core.application.runaction.RouteChains.chainOf(
              httpRequest.runActionRq().route(), httpRequest)
          .forEach(
              link ->
                  link.pathParams()
                      .forEach(
                          (name, value) -> {
                            if (listingFields.contains(name)) {
                              context.put(name, value);
                            }
                          }));
    }
    if (host != null && !(host instanceof Class)) {
      for (var hostField : getAllFields(host.getClass())) {
        if (hostField.equals(field)
            || Modifier.isStatic(hostField.getModifiers())
            || !listingFields.contains(hostField.getName())) {
          continue;
        }
        var value = simpleValue(hostField, host);
        if (value != null) {
          context.put(hostField.getName(), value);
        }
      }
      for (var binding : of(field).context()) {
        var parts = binding.split("=", 2);
        var target = parts[0].trim();
        var source = parts.length > 1 ? parts[1].trim() : target;
        var hostField =
            getAllFields(host.getClass()).stream()
                .filter(f -> f.getName().equals(source))
                .findFirst()
                .orElse(null);
        if (hostField == null) {
          throw new IllegalStateException(
              "@Subresource "
                  + field.getName()
                  + ": context '"
                  + binding
                  + "' names "
                  + source
                  + ", which "
                  + host.getClass().getSimpleName()
                  + " does not have");
        }
        var value = simpleValue(hostField, host);
        if (value != null) {
          context.put(target, value);
        }
      }
    }
    return context;
  }

  private static Object simpleValue(Field field, Object host) {
    var type = field.getType();
    var simple =
        String.class.equals(type)
            || Number.class.isAssignableFrom(type)
            || type.isPrimitive()
            || Boolean.class.equals(type)
            || type.isEnum();
    if (!simple) {
      return null;
    }
    try {
      field.setAccessible(true);
      var value = field.get(host);
      return value == null ? null : type.isEnum() ? value.toString() : value;
    } catch (Exception e) {
      return null;
    }
  }

  /** The sub-listing's title: its type's {@code @Title}, else the field name humanized. */
  static String title(Field field) {
    var title = MetaAnnotations.find(field.getType(), Title.class);
    if (title != null && !title.value().isBlank()) {
      return title.value();
    }
    return Humanizer.toUpperCaseFirst(field.getName());
  }

  /** A tab a sub-resource opens when it names none of the page's own. */
  record SyntheticTab(String value, String key) implements Tab {
    @Override
    public int order() {
      return 0;
    }

    @Override
    public String shortcut() {
      return "";
    }

    @Override
    public boolean open() {
      return false;
    }

    @Override
    public String show() {
      return "";
    }

    @Override
    public Tab.Load load() {
      return Tab.Load.EAGER;
    }

    @Override
    public Class<? extends Annotation> annotationType() {
      return Tab.class;
    }
  }
}
