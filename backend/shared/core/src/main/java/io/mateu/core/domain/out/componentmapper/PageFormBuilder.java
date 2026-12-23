package io.mateu.core.domain.out.componentmapper;

import static io.mateu.core.domain.out.componentmapper.ReflectionFormFieldMapper.*;
import static io.mateu.core.infra.reflection.read.AllEditableFieldsProvider.getAllEditableFields;

import io.mateu.core.domain.Authorizer;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.EditableOnlyWhenCreating;
import io.mateu.uidl.annotations.GeneratedValue;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.ReadOnlyUnless;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.*;
import java.lang.reflect.Field;
import java.util.*;

public class PageFormBuilder {

  public static Collection<? extends Component> getView(
      Object instance,
      String baseUrl,
      String route,
      String consumedRoute,
      String initiatorComponentId,
      HttpRequest httpRequest,
      boolean readOnly,
      boolean forCreationForm) {
    return getView(
        "",
        instance,
        baseUrl,
        route,
        consumedRoute,
        initiatorComponentId,
        httpRequest,
        readOnly,
        forCreationForm);
  }

  public static Collection<? extends Component> getView(
      String prefix,
      Object instance,
      String baseUrl,
      String route,
      String consumedRoute,
      String initiatorComponentId,
      HttpRequest httpRequest,
      boolean readOnly,
      boolean forCreationForm) {
    var instanceType = instance instanceof Class ? (Class) instance : instance.getClass();
    int maxColumns = getFormColumns(instanceType);
    return getForm(
        prefix,
        instance,
        baseUrl,
        route,
        consumedRoute,
        initiatorComponentId,
        httpRequest,
        forCreationForm,
        readOnly,
        maxColumns,
        0);
  }

  /**
   * The form's column count: {@code @FormLayout(columns = N)} when declared, 2 for a {@code @Zones}
   * form, else inferred from the form's size — 1 column up to 6 visible fields, 2 from 7 on (see
   * {@link FormColumnsInference}).
   */
  public static int getFormColumns(Class<?> instanceType) {
    return FormColumnsInference.formColumns(instanceType);
  }

  public static Collection<? extends Component> getForm(
      Object instance,
      String baseUrl,
      String route,
      String consumedRoute,
      String initiatorComponentId,
      HttpRequest httpRequest,
      boolean forCreationForm,
      boolean readOnly,
      int maxColumns,
      int level) {
    return getForm(
        "",
        instance,
        baseUrl,
        route,
        consumedRoute,
        initiatorComponentId,
        httpRequest,
        forCreationForm,
        readOnly,
        maxColumns,
        level);
  }

  public record SectionFields(String label, List<Field> fields, int columns) {}

  public record TabFields(String label, List<Field> fields, int columns) {}

  public static Collection<? extends Component> getForm(
      String prefix,
      Object instance,
      String baseUrl,
      String route,
      String consumedRoute,
      String initiatorComponentId,
      HttpRequest httpRequest,
      boolean forCreationForm,
      boolean readOnly,
      int maxColumns,
      int level) {
    // Grouped BEFORE filtering: a hidden field may be the one carrying the @Section.
    var grouping =
        FormSectionGrouper.group(
            getFormFields(instance),
            maxColumns,
            field ->
                FormFieldFilter.filterField(field, forCreationForm, readOnly, instance, httpRequest)
                    && (readOnly || !FormFieldFilter.hiddenInEditor(field, forCreationForm))
                    && (!readOnly || !FormFieldFilter.hiddenInView(field)));
    return SectionFormRenderer.render(
        grouping.sections(),
        grouping.fieldsPerSection(),
        prefix,
        instance,
        baseUrl,
        route,
        consumedRoute,
        initiatorComponentId,
        httpRequest,
        forCreationForm,
        readOnly,
        level);
  }

  private static Collection<Field> getFormFields(Object instance) {
    if (instance instanceof EditableFieldsProvider editableFieldsProvider) {
      return editableFieldsProvider.allEditableFields();
    }
    if (instance instanceof Class<?> type) {
      return getAllEditableFields(type);
    }
    return getAllEditableFields(getClass(instance));
  }

  static Object getInstance(Object instance) {
    if (Class.class.equals(instance.getClass())) {
      return null;
    }
    return instance;
  }

  private static Class getClass(Object instance) {
    if (Class.class.equals(instance.getClass())) {
      return (Class) instance;
    }
    return instance.getClass();
  }

  public static boolean isReadOnly(
      Field field, Object instance, boolean forCreationForm, HttpRequest httpRequest) {
    // a field rule by scope (FieldOverrideStore) wins over @ReadOnly / a ReadOnlySupplier, both
    // ways, but never over the view, the technical locks or a permission
    var override = io.mateu.core.domain.FieldRuleOverrides.of(field, instance, httpRequest);
    return (instance != null && MetaAnnotations.isPresent(instance.getClass(), ReadOnly.class))
        || override.locked()
        || (!override.unlocked() && MetaAnnotations.isPresent(field, ReadOnly.class))
        || MetaAnnotations.isPresent(field, GeneratedValue.class)
        || (!forCreationForm && MetaAnnotations.isPresent(field, EditableOnlyWhenCreating.class))
        // a crud's edit form shows the record's technical id, but never as an input
        || TechnicalId.isLockedOnTheEditForm(field, instance, forCreationForm, httpRequest)
        || readOnlyByPermission(field, instance, httpRequest)
        || (!override.unlocked()
            && instance instanceof ReadOnlySupplier ros
            && ros.isReadOnly(field.getName(), httpRequest));
  }

  /**
   * Whether the editor (or, with {@code forCreationForm}, the creation form) renders no input for
   * {@code field} at all — what a save must then not take from the client either.
   */
  public static boolean isHiddenInEditor(Field field, boolean forCreationForm) {
    return FormFieldFilter.hiddenInEditor(field, forCreationForm);
  }

  /** Read-only when a {@link ReadOnlyUnless} on the field or the view is not satisfied. */
  static boolean readOnlyByPermission(Field field, Object instance, HttpRequest httpRequest) {
    if (MetaAnnotations.isPresent(field, ReadOnlyUnless.class)
        && !Authorizer.isAuthorized(
            MetaAnnotations.find(field, ReadOnlyUnless.class), httpRequest)) {
      return true;
    }
    return instance != null
        && MetaAnnotations.isPresent(instance.getClass(), ReadOnlyUnless.class)
        && !Authorizer.isAuthorized(
            MetaAnnotations.find(instance.getClass(), ReadOnlyUnless.class), httpRequest);
  }

  public static boolean isForm(Object instance) {
    return FormDetector.isForm(instance);
  }

  /**
   * Whether this field renders as an input in an editable form — the question a constraint has to
   * answer before it is sent to the client as a validation.
   *
   * <p>Deliberately the filters {@link #getForm} itself applies with {@code readOnly} false — a
   * validation is only ever enforced on a form the user can type into, so that is the only case
   * worth asking about, and asking it any other way lets the two answers drift. When they drift the
   * form stops being submittable: the client refuses to save over a field that has no input, naming
   * a field nobody can see. ({@code hiddenInView} is not among them on purpose — it hides a field
   * from the read-only view, which is exactly the case this method does not cover.)
   */
  public static boolean rendersAsInput(
      Field field, Object instance, boolean forCreationForm, HttpRequest httpRequest) {
    return FormFieldFilter.filterField(field, forCreationForm, false, instance, httpRequest)
        && !FormFieldFilter.hiddenInEditor(field, forCreationForm);
  }

  /**
   * Whether the user can EDIT this field: it renders as an input ({@link #rendersAsInput}) and is
   * not locked — not {@code @ReadOnly} (on the field or the view), not {@code @PlainText} (the
   * field or its class), not a {@code @ReadOnlyUnless}/{@code @DisabledUnless} the caller does not
   * satisfy, not generated or editable only when creating. Only these fields carry their
   * constraints (to the client as validations, and in the server's own re-check): a constraint the
   * user cannot fix would block the submit for ever, naming a value nobody can change.
   *
   * <p>Without an {@link HttpRequest} there is no form context (a listing, a static export, where
   * access keys are cosmetic): the declared locks are consulted, the rendering and the permission
   * ones are not.
   */
  public static boolean isEditable(
      Field field, Object instance, boolean forCreationForm, HttpRequest httpRequest) {
    if (httpRequest != null && !rendersAsInput(field, instance, forCreationForm, httpRequest)) {
      return false;
    }
    var viewClass = instance != null ? instance.getClass() : field.getDeclaringClass();
    var override = io.mateu.core.domain.FieldRuleOverrides.of(field, instance, httpRequest);
    if (MetaAnnotations.isPresent(viewClass, ReadOnly.class)
        || override.locked()
        || (!override.unlocked() && MetaAnnotations.isPresent(field, ReadOnly.class))
        || MetaAnnotations.isPresent(field, GeneratedValue.class)
        || (!forCreationForm && MetaAnnotations.isPresent(field, EditableOnlyWhenCreating.class))
        || TechnicalId.isLockedOnTheEditForm(field, instance, forCreationForm, httpRequest)
        || MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.PlainText.class)
        || MetaAnnotations.isPresent(viewClass, io.mateu.uidl.annotations.PlainText.class)
        || MetaAnnotations.isPresent(
            field.getDeclaringClass(), io.mateu.uidl.annotations.PlainText.class)
        || isPlainTextStereotype(field)) {
      return false;
    }
    if (httpRequest == null) {
      return true;
    }
    if (readOnlyByPermission(field, instance, httpRequest)) {
      return false;
    }
    var disabledUnless =
        MetaAnnotations.find(field, io.mateu.uidl.annotations.DisabledUnless.class);
    if (disabledUnless != null && !Authorizer.isAuthorized(disabledUnless, httpRequest)) {
      return false;
    }
    return override.unlocked()
        || !(instance instanceof ReadOnlySupplier ros
            && ros.isReadOnly(field.getName(), httpRequest));
  }

  private static boolean isPlainTextStereotype(Field field) {
    var stereotype = MetaAnnotations.find(field, io.mateu.uidl.annotations.Stereotype.class);
    return stereotype != null && stereotype.value() == io.mateu.uidl.data.FieldStereotype.plainText;
  }
}
