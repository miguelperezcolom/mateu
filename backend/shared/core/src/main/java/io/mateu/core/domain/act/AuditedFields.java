package io.mateu.core.domain.act;

import static io.mateu.uidl.Humanizer.toUpperCaseFirst;
import static io.mateu.uidl.reflection.GenericClassProvider.getGenericClass;

import io.mateu.core.domain.ComponentState;
import io.mateu.core.domain.FieldAccess;
import io.mateu.core.domain.out.componentmapper.FieldMetadataExtractor;
import io.mateu.core.domain.out.componentmapper.TranslatorContext;
import io.mateu.core.infra.DefaultTranslator;
import io.mateu.core.infra.declarative.orchestrators.crud.Crud;
import io.mateu.core.infra.declarative.orchestrators.editableview.AutoEditableView;
import io.mateu.core.infra.declarative.orchestrators.editableview.EditableView;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.core.infra.reflection.read.AllFieldsProvider;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.data.AuditEntry;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Page;
import io.mateu.uidl.data.Pageable;
import io.mateu.uidl.interfaces.Creatable;
import io.mateu.uidl.interfaces.Editable;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.Navigable;
import java.lang.reflect.Modifier;
import java.lang.reflect.ParameterizedType;
import java.lang.reflect.Type;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.IdentityHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.function.Supplier;
import java.util.regex.Pattern;
import lombok.extern.slf4j.Slf4j;

/**
 * What of an audit trail its reader may see: an entry about a field they may not see is left out
 * whole, before the page, the groups and the totals are made of the rest. The other backends do the
 * same.
 */
@Slf4j
final class AuditedFields {

  /** How many entries are asked for at a time, and at most (and in how many calls). */
  private static final int STEP = 500;

  private static final int MOST = 10_000;
  private static final int CALLS = 200;
  private static final int DEEPEST = 5;
  private static final Pattern SEPARATORS = Pattern.compile("[^\\p{L}\\p{N}\\p{M}]+");
  private static final Pattern SPACES = Pattern.compile("\\s+");

  /** A field of the records of a trail: what it is called, and the fields inside it. */
  private record Field(Set<String> names, boolean hidden, List<Field> within) {}

  private record Inner(Field field, Set<String> texts) {}

  private final HttpRequest httpRequest;
  private final Set<String> noted = new HashSet<>();
  private final List<Field> fields = new ArrayList<>();
  private final List<Inner> inner = new ArrayList<>();
  private final Set<String> seen = new HashSet<>();
  // what the hidden ones and the others are called, as written
  private final Set<String> hiddenTexts = new HashSet<>();
  private final Set<String> shownTexts = new HashSet<>();
  private final Map<String, Boolean> said = new HashMap<>();
  private boolean any;

  private AuditedFields(HttpRequest httpRequest) {
    this.httpRequest = httpRequest;
  }

  /**
   * The fields of the audited view and of the records it shows with their names (id, and label in
   * every language the server has), and which the caller may not see. A hidden field inside another
   * counts by its name alone too, unless one they may see has it.
   */
  static AuditedFields keptFrom(Object audited, HttpRequest httpRequest) {
    return TranslatorContext.within(httpRequest, () -> fieldsOf(audited, httpRequest));
  }

  private static AuditedFields fieldsOf(Object audited, HttpRequest httpRequest) {
    var of = new AuditedFields(httpRequest);
    var classes = recordClasses(audited);
    for (var type : classes) {
      ComponentState.hiddenOf(type, httpRequest).forEach(name -> of.noted.add(plain(name)));
    }
    of.noted.remove("");
    of.any = !of.noted.isEmpty();
    of.noted.forEach(name -> of.fields.add(new Field(Set.of(name), true, List.of())));
    for (var type : classes) {
      of.walk(type, of.fields, "", false, List.of(type));
    }
    for (var each : of.inner) {
      var names = new HashSet<>(each.field().names());
      names.removeAll(of.seen);
      of.fields.add(new Field(names, true, each.field().within()));
      each.texts().stream()
          .filter(text -> !of.shownTexts.contains(text))
          .forEach(of.hiddenTexts::add);
    }
    return of;
  }

  private static Collection<Class<?>> recordClasses(Object audited) {
    var type = audited.getClass();
    var out = new LinkedHashSet<Class<?>>();
    out.add(type);
    if (audited instanceof Crud<?, ?, ?, ?, ?, ?> crud) {
      List.<Supplier<Class<?>>>of(
              crud::rowClass,
              crud::viewClass,
              crud::editorClass,
              crud::creationFormClass,
              crud::entityClass)
          .forEach(declared -> add(out, declared));
    } else if (audited instanceof Listing<?> listing) {
      add(out, listing::rowClass);
      if (audited instanceof Navigable<?, ?>) {
        add(out, () -> getGenericClass(type, Navigable.class, "Detail"));
      }
      if (audited instanceof Editable<?, ?>) {
        add(out, () -> getGenericClass(type, Editable.class, "Editor"));
      }
      if (audited instanceof Creatable<?, ?>) {
        add(out, () -> getGenericClass(type, Creatable.class, "Form"));
      }
    }
    if (audited instanceof AutoEditableView<?>) {
      add(out, () -> getGenericClass(type, AutoEditableView.class, "T"));
    } else if (audited instanceof EditableView<?, ?>) {
      add(out, () -> getGenericClass(type, EditableView.class, "V"));
      add(out, () -> getGenericClass(type, EditableView.class, "E"));
    }
    return out;
  }

  private static void add(Set<Class<?>> out, Supplier<Class<?>> declared) {
    try {
      var type = declared.get();
      if (FieldAccess.isApplicationType(type)) {
        out.add(type);
      }
    } catch (RuntimeException e) {
      log.debug("a class the audited view does not declare", e);
    }
  }

  private void walk(
      Class<?> type, List<Field> into, String path, boolean hidden, List<Class<?>> above) {
    var unreadable = FieldAccess.unreadable(type, httpRequest);
    for (var declared : AllFieldsProvider.getAllFields(type)) {
      if (Modifier.isStatic(declared.getModifiers())) {
        continue;
      }
      var at = path + declared.getName();
      var unseen = hidden || unreadable.contains(declared.getName()) || noted.contains(plain(at));
      var names = new HashSet<String>();
      var texts = new HashSet<String>();
      for (var text : textsOf(declared)) {
        names.add(plain(text));
        texts.add(raw(text));
      }
      names.remove("");
      var field = new Field(names, unseen, new ArrayList<>());
      into.add(field);
      any |= unseen;
      if (unseen && !path.isEmpty()) {
        inner.add(new Inner(field, texts));
      } else if (unseen) {
        hiddenTexts.addAll(texts);
      } else if (path.isEmpty()) {
        seen.addAll(names);
        shownTexts.addAll(texts);
      }
      var nested = held(declared.getGenericType());
      if (nested != null && !above.contains(nested) && above.size() <= DEEPEST) {
        var down = new ArrayList<>(above);
        down.add(nested);
        walk(nested, field.within(), at + "-", unseen, down);
      }
    }
  }

  /** What a field may be called: its id, and its label as the readers of each language see it. */
  private static Set<String> textsOf(java.lang.reflect.Field field) {
    var label = MetaAnnotations.find(field, Label.class);
    var written = label != null ? label.value() : toUpperCaseFirst(field.getName());
    var drawn = FieldMetadataExtractor.getLabel(field);
    var out = new LinkedHashSet<>(List.of(field.getName(), written, drawn));
    out.addAll(DefaultTranslator.inEveryLanguage(written));
    out.addAll(DefaultTranslator.inEveryLanguage(drawn));
    return out;
  }

  /** The application's class a field holds, or a collection of; else null. */
  private static Class<?> held(Type type) {
    if (type instanceof Class<?> declared) {
      if (declared.isArray()) {
        return held(declared.getComponentType());
      }
      return FieldAccess.isApplicationType(declared) ? declared : null;
    }
    if (type instanceof ParameterizedType parameterized) {
      var raw = held(parameterized.getRawType());
      if (raw != null) {
        return raw;
      }
      for (var argument : parameterized.getActualTypeArguments()) {
        var found = held(argument);
        if (found != null) {
          return found;
        }
      }
    }
    return null;
  }

  private static String raw(String name) {
    return SPACES.matcher(name).replaceAll(" ").strip().toLowerCase(Locale.ROOT);
  }

  /** A name as it is compared: its letters and digits, without case. */
  private static String plain(String name) {
    return SEPARATORS.matcher(name == null ? "" : name).replaceAll("").toLowerCase(Locale.ROOT);
  }

  /** Whether what an entry says it is about is a field the caller may not see, or is inside one. */
  boolean hold(String name) {
    return name != null
        && !name.isEmpty()
        && said.computeIfAbsent(name, text -> new Reading(text).isAboutHidden());
  }

  /**
   * A text read as a path through the fields. A position or a key in a list, or something before
   * the first name, may be skipped: the reading that skips least says what it is about. Of two that
   * skip the same, a whole name goes before the start of one, and a hidden one before another.
   */
  private final class Reading {
    private static final int WHOLE_HIDDEN = 0;
    private static final int WHOLE_SHOWN = 1;
    private static final int INSIDE_HIDDEN = 2;

    private final String text;
    private final Set<Integer> cuts = new LinkedHashSet<>();
    private final Map<List<Field>, Map<Integer, Integer>> been = new IdentityHashMap<>();
    private String name;
    private int skippedLeast = Integer.MAX_VALUE;
    private int kind = WHOLE_SHOWN;

    private Reading(String text) {
      this.text = text;
    }

    private boolean isAboutHidden() {
      var written = raw(text);
      if (hiddenTexts.contains(written) || shownTexts.contains(written)) {
        return hiddenTexts.contains(written);
      }
      var starts = new LinkedHashSet<>(List.of(0));
      var letters = new StringBuilder();
      var last = 0;
      var separators = SEPARATORS.matcher(text);
      while (separators.find()) {
        letters.append(text.substring(last, separators.start()).toLowerCase(Locale.ROOT));
        last = separators.end();
        var mark = SPACES.matcher(separators.group()).replaceAll("").replace("_", "");
        if (!mark.isEmpty()) {
          cuts.add(letters.length());
          if (!"-".equals(mark) || separators.group().length() > 1) {
            starts.add(letters.length());
          }
        }
      }
      name = letters.append(text.substring(last).toLowerCase(Locale.ROOT)).toString();
      for (var start : starts) {
        if (start < name.length()) {
          read(fields, start, start);
        }
      }
      return kind != WHOLE_SHOWN;
    }

    private void found(int skipped, int as) {
      if (skipped < skippedLeast || (skipped == skippedLeast && as < kind)) {
        skippedLeast = skipped;
        kind = as;
      }
    }

    private void read(List<Field> among, int at, int skipped) {
      var here = been.computeIfAbsent(among, fresh -> new HashMap<>());
      if (here.getOrDefault(at, Integer.MAX_VALUE) <= skipped) {
        return;
      }
      here.put(at, skipped);
      for (var field : among) {
        for (var called : field.names()) {
          if (!name.startsWith(called, at)) {
            continue;
          }
          var to = at + called.length();
          if (to == name.length()) {
            found(skipped, field.hidden() ? WHOLE_HIDDEN : WHOLE_SHOWN);
            continue;
          }
          if (field.hidden() && cuts.contains(to)) {
            found(skipped, INSIDE_HIDDEN);
          }
          if (field.within().isEmpty()) {
            continue;
          }
          var digits = to;
          while (digits < name.length() && Character.isDigit(name.charAt(digits))) {
            digits++;
          }
          var after = new LinkedHashSet<>(List.of(to));
          after.add(digits);
          if (cuts.contains(to)) {
            cuts.stream().filter(cut -> cut > to).forEach(after::add);
          }
          for (var goOn : after) {
            read(field.within(), goOn, skipped + goOn - to);
          }
        }
      }
    }
  }

  /**
   * What {@code read} answers, for a caller some fields are kept from. The trail is read from its
   * start and paged here: its own total and pages count entries whose existence is not this
   * caller's to know.
   */
  static ListingData<AuditEntry> visible(
      Function<Pageable, ListingData<AuditEntry>> read,
      AuditedFields kept,
      Pageable pageable,
      Class<?> audited) {
    if (!kept.any) {
      return read.apply(pageable);
    }
    var all = new ArrayList<AuditEntry>();
    List<AuditEntry> before = List.of();
    String whenEmpty = null;
    var sort = pageable != null ? pageable.sort() : List.<io.mateu.uidl.data.Sort>of();
    var step = STEP;
    var total = 0L;
    for (var number = 0; ; number++) {
      var found = read.apply(new Pageable(number, step, sort));
      if (found == null || found.page() == null || found.page().content() == null) {
        break;
      }
      whenEmpty = found.emptyStateMessage();
      var entries = found.page().content();
      total = found.page().totalElements();
      if (entries.isEmpty() || entries.equals(before)) {
        break; // one that answers the same whatever the page has said it all
      }
      all.addAll(entries);
      before = entries;
      if (entries.size() < step && all.size() == total) {
        break; // its total is not to be trusted while it answers full pages, or more than it says
      }
      if (number == 0 && entries.size() < step) {
        step = entries.size(); // it answers no more at a time: the next ones start after them
      }
      if (all.size() >= MOST || number + 1 >= CALLS) {
        log.warn(
            "{}: the history was read up to its entry {}: a caller who may not see every field gets"
                + " none after it",
            audited.getName(),
            all.size());
        total = 0;
        break;
      }
    }
    if (all.size() < total) {
      log.warn(
          "{}: the history answered {} entries of the {} it says it has",
          audited.getName(),
          all.size(),
          total);
    }
    all.removeIf(entry -> kept.hold(entry.field()));
    var size = pageable != null && pageable.size() > 0 ? pageable.size() : Math.max(all.size(), 1);
    var page = pageable != null ? Math.max(pageable.page(), 0) : 0;
    var from = (int) Math.min((long) page * size, all.size());
    var rows = List.copyOf(all.subList(from, (int) Math.min((long) from + size, all.size())));
    return new ListingData<>(new Page<>("", size, page, all.size(), rows), whenEmpty);
  }
}
