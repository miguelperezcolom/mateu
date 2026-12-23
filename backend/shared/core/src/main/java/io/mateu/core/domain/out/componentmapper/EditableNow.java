package io.mateu.core.domain.out.componentmapper;

import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;

import io.mateu.core.domain.Authorizer;
import io.mateu.core.domain.FieldAccess;
import io.mateu.core.infra.declarative.orchestrators.wizard.Wizard;
import io.mateu.core.infra.declarative.orchestrators.wizard.WizardStep;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.Disabled;
import io.mateu.uidl.annotations.Notice;
import io.mateu.uidl.annotations.PlainText;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.ReadOnlyUnless;
import io.mateu.uidl.annotations.Section;
import io.mateu.uidl.annotations.Tab;
import io.mateu.uidl.annotations.Text;
import io.mateu.uidl.annotations.WizardCompletionAction;
import io.mateu.uidl.data.FieldStereotype;
import io.mateu.uidl.interfaces.DisabledSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.ReadOnlySupplier;
import io.mateu.uidl.interfaces.StereotypeSupplier;
import io.mateu.uidl.interfaces.VisibilitySupplier;
import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Predicate;
import lombok.extern.slf4j.Slf4j;

/**
 * Can THIS user edit THIS field of THIS page, as the server draws it?
 *
 * <p>What a page says of a field its user cannot edit is the server's to say. The rule is written
 * the safe way round: a field is the user's only when the answer is yes; every other one, of a kind
 * known here or not, keeps the server's value. A lock nobody can answer for (its code fails) is a
 * lock. The shared table is {@code conformance/lists-in-tabs/editable-now.json}.
 */
@Slf4j
public final class EditableNow {

  /** The stereotypes every renderer draws as a value, never as an input. */
  static final Set<FieldStereotype> SHOWN =
      Set.of(FieldStereotype.plainText, FieldStereotype.badge, FieldStereotype.bulletedList);

  /** Of the class alone: the same for every caller. */
  private static final Map<Class<?>, Boolean> BY_CODE = new ConcurrentHashMap<>();

  private EditableNow() {}

  /** Which fields a page has, and which of them hold a section: {@code PageValues}' to say. */
  public interface Shape {
    boolean skips(Field field);

    boolean isSection(Field field);

    boolean isFramework(Class<?> type);
  }

  /** Whether a page's field embeds a list (or an editable view) as an island. */
  public static boolean isList(Field field) {
    if (MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.Menu.class)) {
      return false;
    }
    Class<?> held = field.getType();
    if (java.util.concurrent.Callable.class.isAssignableFrom(held)
        || java.util.function.Supplier.class.isAssignableFrom(held)) {
      held = null;
      if (field.getGenericType() instanceof java.lang.reflect.ParameterizedType holder
          && holder.getActualTypeArguments().length == 1) {
        var argument = holder.getActualTypeArguments()[0];
        if (argument instanceof java.lang.reflect.WildcardType wildcard
            && wildcard.getUpperBounds().length > 0) {
          argument = wildcard.getUpperBounds()[0];
        }
        if (argument instanceof java.lang.reflect.ParameterizedType generic) {
          argument = generic.getRawType();
        }
        held = argument instanceof Class<?> produced ? produced : null;
      }
    }
    return held != null
        && held != Object.class
        && (Subresources.isSubresource(field)
            || io.mateu.core.infra.declarative.orchestrators.MultiView.class.isAssignableFrom(
                held));
  }

  /** Whether what is DECLARED of the field, for this caller, leaves it without an input. */
  private static boolean declared(
      Class<?> type, Field field, boolean creating, HttpRequest httpRequest) {
    var unless = MetaAnnotations.find(type, ReadOnlyUnless.class);
    return io.mateu.core.infra.declarative.orchestrators.masterdetail.MasterDetailView.class
            .isAssignableFrom(type) // drawn as a view: its parts are what can be edited
        || MetaAnnotations.isPresent(type, ReadOnly.class)
        || MetaAnnotations.isPresent(type, PlainText.class)
        || (unless != null && !Authorizer.isAuthorized(unless, httpRequest))
        || !PageFormBuilder.isEditable(field, null, creating, httpRequest)
        // always: one disabled while an expression holds is an input when it does not
        || (MetaAnnotations.find(field, Disabled.class) instanceof Disabled disabled
            && disabled.value().isEmpty())
        // drawn as a value, or not at all
        || MetaAnnotations.isPresent(field, Notice.class)
        || MetaAnnotations.isPresent(field, Text.class)
        || SHOWN.contains(FieldTypeMapper.getStereotype(field));
  }

  /**
   * Whether the application's own code answers for the fields of {@code type}: a master-detail
   * hides the parts that are not selected in the same way, and that locks nothing.
   */
  private static boolean supplies(Class<?> type, Shape shape) {
    return answers(type, ReadOnlySupplier.class, "isReadOnly", shape)
        || answers(type, VisibilitySupplier.class, "isHidden", shape)
        || answers(type, DisabledSupplier.class, "isDisabled", shape)
        || answers(type, StereotypeSupplier.class, "stereotype", shape);
  }

  private static boolean answers(Class<?> type, Class<?> supplier, String method, Shape shape) {
    if (!supplier.isAssignableFrom(type)) {
      return false;
    }
    try {
      return !shape.isFramework(
          type.getMethod(method, String.class, HttpRequest.class).getDeclaringClass());
    } catch (NoSuchMethodException unknown) {
      return true;
    }
  }

  /** Whether code of {@code type}, or of a section it nests, decides what can be edited. */
  public static boolean byCode(Class<?> type, Shape shape) {
    var known = BY_CODE.get(type);
    if (known == null) {
      known = decides(type, shape, Set.of());
      BY_CODE.put(type, known);
    }
    return known;
  }

  private static boolean decides(Class<?> type, Shape shape, Set<Class<?>> within) {
    if (supplies(type, shape)) {
      return true;
    }
    var inside = new HashSet<>(within);
    inside.add(type);
    return fieldsOf(type, shape).stream()
        .anyMatch(
            f ->
                shape.isSection(f)
                    && !inside.contains(f.getType())
                    && decides(f.getType(), shape, inside));
  }

  private static boolean byItsCode(
      Class<?> type, Object page, String name, Shape shape, HttpRequest httpRequest) {
    if (!supplies(type, shape)) {
      return false;
    }
    if (page == null) {
      return true; // nobody to ask
    }
    try {
      return (page instanceof ReadOnlySupplier locked && locked.isReadOnly(name, httpRequest))
          || (page instanceof VisibilitySupplier hidden && hidden.isHidden(name, httpRequest))
          || (page instanceof DisabledSupplier disabled && disabled.isDisabled(name, httpRequest))
          || (page instanceof StereotypeSupplier drawn
              && drawn.stereotype(name, httpRequest) instanceof FieldStereotype stereotype
              && SHOWN.contains(stereotype));
    } catch (RuntimeException | LinkageError unknown) {
      log.warn(
          "{} failed to say whether '{}' can be edited, and it counts as locked: {}",
          type.getName(),
          name,
          unknown.toString());
      return true; // whoever cannot say does not unlock
    }
  }

  /** Whether the field of {@code page} that holds a section locks what it holds. */
  static boolean shuts(Field field, Object page, boolean creating, HttpRequest httpRequest) {
    var type = page instanceof Class<?> c ? c : page.getClass();
    return declared(type, field, creating, httpRequest)
        || (page instanceof ReadOnlySupplier locked
            && locked.isReadOnly(field.getName(), httpRequest))
        || (page instanceof DisabledSupplier disabled
            && disabled.isDisabled(field.getName(), httpRequest));
  }

  /**
   * Every field of {@code type} a request may write, and of the sections it nests: its key ({@code
   * section-field}), and whether this caller cannot edit it. {@code page}: the page as the server
   * builds it, that its suppliers are asked on; without one only what is declared counts.
   */
  public static Map<String, Boolean> locks(
      Class<?> type, Object page, boolean creating, Shape shape, HttpRequest httpRequest) {
    var out = new LinkedHashMap<String, Boolean>();
    walk(type, page, page != null, creating, "", false, Set.of(), shape, httpRequest, out);
    return out;
  }

  private static void walk(
      Class<?> type,
      Object page,
      boolean asks,
      boolean creating,
      String prefix,
      boolean withinALock,
      Set<Class<?>> within,
      Shape shape,
      HttpRequest httpRequest,
      Map<String, Boolean> out) {
    var shown = shownSections(type, shape);
    var result = resultStep(type);
    var inside = new HashSet<>(within);
    inside.add(type);
    for (var f : fieldsOf(type, shape)) {
      var locked =
          withinALock
              || shown.contains(f.getName())
              || f.getName().equals(result)
              || declared(type, f, creating, httpRequest)
              || (asks && byItsCode(type, page, f.getName(), shape, httpRequest));
      var key = prefix + f.getName();
      if (!shape.isSection(f)) {
        out.put(key, locked);
      } else if (!inside.contains(f.getType())) {
        walk(
            f.getType(),
            page == null ? null : valueOf(f, page),
            asks,
            creating,
            key + "-",
            locked,
            inside,
            shape,
            httpRequest,
            out);
      }
    }
  }

  private static List<Field> fieldsOf(Class<?> type, Shape shape) {
    return getAllFields(type).stream()
        .filter(f -> !Modifier.isStatic(f.getModifiers()) && !f.isSynthetic() && !shape.skips(f))
        .toList();
  }

  /**
   * The fields of the sections drawn as a list of properties, or dense: no inputs — but in one that
   * holds tabs or a list, which is drawn as any other.
   */
  private static Set<String> shownSections(Class<?> type, Shape shape) {
    var out = new LinkedHashSet<String>();
    var group = new ArrayList<Field>();
    Section section = null;
    for (var f : getAllFields(type)) {
      if (Modifier.isStatic(f.getModifiers())) {
        continue;
      }
      var declared = MetaAnnotations.find(f, Section.class);
      if (declared != null && !declared.equals(section)) {
        close(section, group, shape, out);
        section = declared;
        group.clear();
      }
      group.add(f);
    }
    close(section, group, shape, out);
    return out;
  }

  private static void close(Section section, List<Field> group, Shape shape, Set<String> out) {
    if (section != null
        && (section.propertyList() || section.dense())
        && group.stream().noneMatch(f -> MetaAnnotations.isPresent(f, Tab.class) || isList(f))) {
      group.stream()
          // a grid or a form of its own stays as it is
          .filter(f -> !shape.isSection(f))
          .filter(f -> !ReflectionFormFieldMapper.isGrid(f, f.getType()))
          .forEach(f -> out.add(f.getName()));
    }
  }

  /** The step a wizard shows what it did in: nobody edits its fields. */
  private static String resultStep(Class<?> type) {
    if (!Wizard.class.isAssignableFrom(type)) {
      return null;
    }
    var completes =
        java.util.Arrays.stream(type.getMethods())
                .anyMatch(m -> MetaAnnotations.isPresent(m, WizardCompletionAction.class))
            || getAllFields(type).stream()
                .anyMatch(f -> MetaAnnotations.isPresent(f, WizardCompletionAction.class));
    var steps =
        getAllFields(type).stream()
            .filter(f -> WizardStep.class.isAssignableFrom(f.getType()))
            .toList();
    return completes && steps.size() > 1 ? steps.get(steps.size() - 1).getName() : null;
  }

  /** The keys of what the caller may not even see of {@code type}: no text for them carries it. */
  public static Set<String> unseen(Class<?> type, Shape shape, HttpRequest httpRequest) {
    var out = new LinkedHashSet<String>();
    unseen(type, "", Set.of(), shape, httpRequest, out);
    return out;
  }

  private static void unseen(
      Class<?> type,
      String prefix,
      Set<Class<?>> within,
      Shape shape,
      HttpRequest httpRequest,
      Set<String> out) {
    Predicate<Field> mayRead = f -> FieldAccess.mayRead(f, httpRequest);
    var inside = new HashSet<>(within);
    inside.add(type);
    for (var f : fieldsOf(type, shape)) {
      if (!mayRead.test(f)) {
        out.add(prefix + f.getName());
      } else if (shape.isSection(f) && !inside.contains(f.getType())) {
        unseen(f.getType(), prefix + f.getName() + "-", inside, shape, httpRequest, out);
      }
    }
  }

  private static Object valueOf(Field field, Object of) {
    try {
      field.setAccessible(true);
      return field.get(of);
    } catch (IllegalAccessException | RuntimeException unreadable) {
      return null;
    }
  }
}
