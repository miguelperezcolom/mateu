package io.mateu.core.domain.out.componentmapper;

import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.dtos.ComponentDto;
import io.mateu.uidl.annotations.*;
import io.mateu.uidl.data.Status;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.VisibilitySupplier;
import java.lang.reflect.Field;

final class FormFieldFilter {

  static boolean filterField(
      Field field,
      boolean forCreationForm,
      boolean readOnly,
      Object instance,
      HttpRequest httpRequest) {
    if (instance instanceof VisibilitySupplier visibilitySupplier
        && visibilitySupplier.isHidden(field.getName(), httpRequest)) {
      return false;
    }
    // not authorized to see this field (@EyesOnly), or not part of the current audience's
    // projection (@Audience, a UX aid) — the one rule every path shares (FieldAccess)
    if (!io.mateu.core.domain.FieldAccess.isShown(instance, field, httpRequest)) {
      return false;
    }
    // a crud's creation form draws no input for a technical id: the store assigns it
    if (forCreationForm
        && !readOnly
        && TechnicalId.isAssignedOnCreation(field, instance, httpRequest)) {
      return false;
    }
    if (ComponentDto.class.isAssignableFrom(field.getType())) {
      return false;
    }
    if (Status.class.equals(field.getType())) {
      return false;
    }
    if (MetaAnnotations.isPresent(field, Hidden.class)
        && MetaAnnotations.find(field, Hidden.class).value().isEmpty()) {
      return false;
    }
    if (MetaAnnotations.isPresent(field, KPI.class)) {
      return false;
    }
    if (MetaAnnotations.isPresent(field, BadgeInHeader.class)) {
      return false;
    }
    // @Timestamp fields render as the HEADER "last updated" text, never as form fields
    if (MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.Timestamp.class)) {
      return false;
    }
    // @AppContext fields render as HEADER context selectors, never as form fields
    if (MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.AppContext.class)) {
      return false;
    }
    // @Header / @Footer / @Avatar fields are the PAGE's blocks (PageDto header/footer/avatar),
    // never form fields: drawn in the body too, a page with a data field showed them twice
    if (isPageDecoration(field)) {
      return false;
    }
    // @Aside fields render in the ContentLayout aside slot, not the form body
    if (MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.Aside.class)) {
      return false;
    }
    if (MetaAnnotations.isPresent(field, Menu.class)) {
      return false;
    }
    if (MetaAnnotations.isPresent(field, Lookup.class)) {
      return true;
    }
    if (MetaAnnotations.isPresent(field, Searchable.class)) {
      return true;
    }
    if (MetaAnnotations.isPresent(field, Composition.class)) {
      // The store-backed child CRUD @Composition declares is not implemented: render nothing
      // rather than a placeholder (it showed a literal "Pending" in read-only views), and say so.
      warnCompositionOnce(field);
      return false;
    }
    return !isAFormInsideOneOfItsClass(field, instance, httpRequest);
  }

  /** Whether {@code field} of {@code instance} would be a form inside one of its own class. */
  private static boolean isAFormInsideOneOfItsClass(
      Field field, Object instance, HttpRequest httpRequest) {
    if (instance == null || !mayBeForm(field, field.getType())) {
      return false;
    }
    var value =
        instance instanceof Class<?>
            ? null
            : io.mateu.core.infra.reflection.read.ValueProvider.getValue(field, instance);
    var type = value != null ? value.getClass() : field.getType();
    return HeldForms.isHeldBy(type, instance, httpRequest)
        && mayBeForm(field, type)
        && io.mateu.core.infra.adapters.AdapterRegistry.find(type) == null;
  }

  private static boolean mayBeForm(Field field, Class<?> type) {
    return !java.util.concurrent.Callable.class.isAssignableFrom(type)
        && (DrawnFields.isForm(field, type)
            || (MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.Inline.class)
                && NestedPrefixes.isNestedForm(field, type)));
  }

  /**
   * Whether the field renders in the form body for SOME caller in SOME mode — the class-only part
   * of {@link #filterField} (no instance, no request, no permissions), plus the {@code @Version}
   * plumbing no editor shows. What {@link FormColumnsInference} counts.
   */
  static boolean rendersInAnyForm(Field field) {
    if (ComponentDto.class.isAssignableFrom(field.getType())
        || Status.class.equals(field.getType())) {
      return false;
    }
    if (MetaAnnotations.isPresent(field, Hidden.class)
        && MetaAnnotations.find(field, Hidden.class).value().isEmpty()) {
      return false;
    }
    if (MetaAnnotations.isPresent(field, Lookup.class)
        || MetaAnnotations.isPresent(field, Searchable.class)) {
      return true;
    }
    return !MetaAnnotations.isPresent(field, KPI.class)
        && !MetaAnnotations.isPresent(field, BadgeInHeader.class)
        && !MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.Timestamp.class)
        && !MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.AppContext.class)
        && !isPageDecoration(field)
        && !MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.Aside.class)
        && !MetaAnnotations.isPresent(field, Menu.class)
        && !MetaAnnotations.isPresent(field, Composition.class)
        && !MetaAnnotations.isPresent(field, Version.class)
        && !io.mateu.core.infra.declarative.orchestrators.crud.OptimisticLock.isStoreManaged(field);
  }

  /** A {@code @Header}, {@code @Footer} or {@code @Avatar} field: one of the page's blocks. */
  static boolean isPageDecoration(Field field) {
    return MetaAnnotations.isPresent(field, Header.class)
        || MetaAnnotations.isPresent(field, Footer.class)
        || MetaAnnotations.isPresent(field, Avatar.class);
  }

  private static final java.util.Set<String> WARNED_COMPOSITIONS =
      java.util.concurrent.ConcurrentHashMap.newKeySet();

  private static void warnCompositionOnce(Field field) {
    var key = field.getDeclaringClass().getName() + "." + field.getName();
    if (WARNED_COMPOSITIONS.add(key)) {
      org.slf4j.LoggerFactory.getLogger(FormFieldFilter.class)
          .warn(
              "@Composition on {} is not rendered: the store-backed child list it declares is not"
                  + " implemented. Show the children with a List field (an editable grid) or an"
                  + " embedded orchestrator instead.",
              key);
    }
  }

  static boolean hiddenInView(Field field) {
    return MetaAnnotations.isPresent(field, HiddenInView.class);
  }

  static boolean hiddenInEditor(Field field, boolean forCreationForm) {
    // The optimistic-lock version is plumbing, not data the user edits: it rides in the state
    // (the save compares it) but never as an input. It showed as an editable number, so a user
    // could type their way past the conflict check. A read-only view still shows it.
    if (MetaAnnotations.isPresent(field, Version.class)
        || io.mateu.core.infra.declarative.orchestrators.crud.OptimisticLock.isStoreManaged(
            field)) {
      return true;
    }
    if (forCreationForm) {
      return MetaAnnotations.isPresent(field, HiddenInCreate.class);
    }
    return MetaAnnotations.isPresent(field, HiddenInEditor.class);
  }
}
