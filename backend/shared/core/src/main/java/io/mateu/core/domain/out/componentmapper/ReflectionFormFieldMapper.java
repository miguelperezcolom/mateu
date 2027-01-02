package io.mateu.core.domain.out.componentmapper;

import static io.mateu.core.domain.BasicTypeChecker.isBasic;
import static io.mateu.core.domain.BasicTypeChecker.isBasicArray;
import static io.mateu.core.domain.out.componentmapper.FieldMetadataExtractor.*;
import static io.mateu.core.domain.out.componentmapper.FieldTypeMapper.*;
import static io.mateu.core.domain.out.componentmapper.GridColumnBuilder.createCrudForField;
import static io.mateu.core.infra.reflection.read.ValueProvider.getValue;
import static io.mateu.uidl.reflection.GenericClassProvider.getGenericClass;

import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.*;
import io.mateu.uidl.annotations.Text;
import io.mateu.uidl.data.*;
import io.mateu.uidl.data.Status;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.ModelSupplier;
import io.mateu.uidl.interfaces.ReadOnlySupplier;
import java.lang.reflect.Field;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;

public class ReflectionFormFieldMapper {

  public static Component getFormField(
      Field field,
      Object instance,
      String baseUrl,
      String route,
      String consumedRoute,
      String initiatorComponentId,
      HttpRequest httpRequest,
      boolean forCreationForm,
      int maxColumns,
      int level) {
    return getFormField(
        field,
        instance,
        baseUrl,
        route,
        consumedRoute,
        initiatorComponentId,
        httpRequest,
        isReadOnly(field, instance, httpRequest),
        forCreationForm,
        maxColumns,
        level);
  }

  public static Component getFormField(
      Field field,
      Object instance,
      String baseUrl,
      String route,
      String consumedRoute,
      String initiatorComponentId,
      HttpRequest httpRequest,
      boolean readOnly,
      boolean forCreationForm,
      int maxColumns,
      int level) {
    return getFormField(
        "",
        field,
        instance,
        baseUrl,
        route,
        consumedRoute,
        initiatorComponentId,
        httpRequest,
        readOnly,
        forCreationForm,
        maxColumns,
        level);
  }

  public static Component getFormField(
      String prefix,
      Field field,
      Object instance,
      String baseUrl,
      String route,
      String consumedRoute,
      String initiatorComponentId,
      HttpRequest httpRequest,
      boolean readOnly,
      boolean forCreationForm,
      int maxColumns,
      int level) {
    if (instance instanceof ModelSupplier modelSupplier) {
      instance = modelSupplier.model();
    }
    var fieldType = field.getType();
    if (MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.ContentSlot.class)) {
      // a hole for managed content: the field's value is irrelevant, the slot is resolved by the
      // server against the content remote (see MicroFrontendServerResolver)
      var slot = MetaAnnotations.find(field, io.mateu.uidl.annotations.ContentSlot.class);
      return io.mateu.uidl.data.ContentSlot.builder()
          .key(slot.key())
          .fallback(slot.fallback().isBlank() ? null : slot.fallback())
          .timeoutMs(slot.timeoutMs() > 0 ? slot.timeoutMs() : null)
          .description(slot.description().isBlank() ? null : slot.description())
          .degradeToClient(slot.degradeToClient())
          .style("width: 100%;")
          .build();
    }
    Object produced = null;
    if (Callable.class.isAssignableFrom(field.getType())) {
      var value = getValue(field, instance);
      // A Callable is COMPUTED, never typed into: a basic result (a String, a number, a date…) is
      // shown as read-only text under the field's label. It used to be mapped by its value's
      // class, which turned a Callable<String> into an empty editable text box — one that the
      // state serializer rightly skips (a holder is not data), so nothing could ever read it.
      // A Callable of a Component / an adapted type / an orchestrator keeps its island treatment.
      if (value == null || isBasic(value.getClass())) {
        return CustomField.builder()
            .id(ruledId(prefix, field))
            .label(getLabel(field))
            .content(
                new io.mateu.uidl.data.Text(
                    field.getName() + "-computed", value == null ? "" : String.valueOf(value)))
            .colspan(getColspan(field, instance, httpRequest))
            .style("width: 100%;")
            .build();
      }
      fieldType = value.getClass();
      produced = value;
    }
    // A field whose type is a routed orchestrator (a MultiView subclass) is embedded as a mediator
    // sub-app. This must run before the generic Component branch below, since orchestrators are
    // themselves Components (via DtoSupplier) and their field value is typically null.
    if (EmbeddedOrchestratorFieldBuilder.isIsland(field, fieldType)) {
      // a Callable is embedded as the orchestrator it produced (its class and its scope)
      return EmbeddedOrchestratorFieldBuilder.build(
          prefix,
          field,
          fieldType,
          produced,
          instance,
          initiatorComponentId,
          httpRequest,
          maxColumns);
    }
    // A field whose type has a registered ComponentAdapter is rendered as an independent island:
    // its value is bridged into a ComponentTreeSupplier, which ComponentToFragmentDtoMapper maps to
    // its own ServerSideComponentDto (own serverSideType + state + actions). It therefore
    // round-trips through the adapter on its own actions — no parent state/deserialize involvement.
    var fieldAdapter = io.mateu.core.infra.adapters.AdapterRegistry.find(fieldType);
    if (fieldAdapter != null) {
      var value = getValue(field, instance);
      if (value != null) {
        var bridge = new io.mateu.core.infra.adapters.AdaptedComponentTree(value, fieldAdapter);
        return CustomField.builder()
            .id(ruledId(prefix, field))
            .label(getLabel(field))
            .content(bridge)
            .colspan(getColspan(field, instance, httpRequest))
            .style("width: 100%;")
            .build();
      }
    }
    if (Component.class.isAssignableFrom(fieldType)) {
      var component = (Component) getValue(field, instance);
      // A Component is not data: when the view is rebuilt from the client's state the field is
      // null. Draw an empty field instead of failing.
      return CustomField.builder()
          .id(ruledId(prefix, field))
          .label(getLabel(field))
          .content(component != null ? LoadAnnotations.part(prefix, field, component) : new Div(""))
          .colspan(getColspan(field, instance, httpRequest))
          .style(component != null ? component.style() : null)
          .build();
    }
    if (MetaAnnotations.isPresent(field, Composition.class)) {
      return compositionField();
    }
    // a field declared Object that holds a map is a map, not a form with the map's internals
    if (Object.class.equals(fieldType)
        && !(instance instanceof Class)
        && getValue(field, instance) instanceof Map) {
      fieldType = Map.class;
    }
    if (isGrid(field, fieldType)) {
      return createCrudForField(
          field,
          prefix,
          readOnly || PageFormBuilder.isReadOnly(field, instance, forCreationForm, httpRequest),
          instance,
          httpRequest);
    }
    if (!isBasic(fieldType)
        // a @Searchable holds ids (a UUID, a Set or an array of them…), never a nested form
        && !MetaAnnotations.isPresent(field, Searchable.class)
        // a List/Set of enum constants shown as a multi-choice widget is a field, not a form
        && !ChoiceCollections.isChoiceCollection(field)
        && !fieldType.isEnum()
        && !List.class.isAssignableFrom(fieldType)
        && !isSetOfValues(field, fieldType)
        && !Map.class.isAssignableFrom(fieldType)
        && !Amount.class.equals(fieldType)
        && !Status.class.equals(fieldType)
        && !ColumnActionGroup.class.equals(fieldType)
        && !ColumnAction.class.equals(fieldType)
        && !isBasicArray(fieldType)) {
      return buildNestedFormField(
          prefix,
          field,
          instance,
          baseUrl,
          route,
          consumedRoute,
          initiatorComponentId,
          httpRequest,
          forCreationForm,
          readOnly,
          maxColumns,
          level + 1);
    }
    if (MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.Notice.class)) {
      // @Notice on a String field: the field's value is the notice text (interpolated from the
      // state, like @Text) — the renderer hides the notice while the value is blank.
      var annotation = MetaAnnotations.find(field, io.mateu.uidl.annotations.Notice.class);
      return io.mateu.uidl.data.Notice.builder()
          .id(getFieldId(field, prefix, readOnly))
          .text(stateExpression(prefix + field.getName()))
          .theme(annotation.theme())
          .icon(annotation.icon().isBlank() ? null : annotation.icon())
          .actionLabel(annotation.actionLabel().isBlank() ? null : annotation.actionLabel())
          .actionId(annotation.actionId().isBlank() ? null : annotation.actionId())
          .slim(annotation.slim())
          .fullWidth(annotation.fullWidth())
          .build();
    }
    if (MetaAnnotations.isPresent(field, Text.class)) {
      var colspan = getColspan(field, instance, httpRequest);
      var attributes = new HashMap<String, String>();
      if (colspan > 1) {
        attributes.put("data-colspan", "" + colspan);
      }
      return io.mateu.uidl.data.Text.builder()
          .id(getFieldId(field, prefix, readOnly))
          .container(MetaAnnotations.find(field, Text.class).container())
          .size(MetaAnnotations.find(field, Text.class).size())
          .noMargins(MetaAnnotations.find(field, Text.class).noMargins())
          .text(stateExpression(prefix + field.getName()))
          .attributes(attributes)
          .build();
    }
    return StandardFormFieldBuilder.build(
        prefix, field, instance, httpRequest, readOnly, forCreationForm);
  }

  /**
   * The {@code ${…}} expression reading a state key. A nested field's key carries its prefix
   * ({@code address-street}), which is not an identifier — {@code state.address-street} would
   * evaluate as a subtraction — so such keys use bracket access, which every renderer's
   * interpolator understands.
   */
  static String stateExpression(String key) {
    return key.matches("[A-Za-z_$][A-Za-z0-9_$]*")
        ? "${state." + key + "}"
        : "${state['" + key.replace("\\", "\\\\").replace("'", "\\'") + "']}";
  }

  /** A Set of plain values, or of the ids a {@code @Lookup} gives: a field, like a List of them. */
  private static boolean isSetOfValues(Field field, Class<?> fieldType) {
    return java.util.Set.class.isAssignableFrom(fieldType)
        && (MetaAnnotations.isPresent(field, Lookup.class)
            || isBasic(getGenericClass(field, java.util.Set.class, "E")));
  }

  /** Whether the field is drawn as a grid of rows. */
  static boolean isGrid(Field field, Class<?> fieldType) {
    return List.class.isAssignableFrom(fieldType)
        && !MetaAnnotations.isPresent(field, Lookup.class)
        && !MetaAnnotations.isPresent(field, Searchable.class)
        && !MetaAnnotations.isPresent(field, Composition.class)
        && !ChoiceCollections.isChoiceCollection(field)
        && !isBasic(getGenericClass(field, List.class, "E"));
  }

  private static boolean isReadOnly(Field field, Object instance, HttpRequest httpRequest) {
    return MetaAnnotations.isPresent(instance.getClass(), ReadOnly.class)
        || MetaAnnotations.isPresent(field, ReadOnly.class)
        || MetaAnnotations.isPresent(field, GeneratedValue.class)
        || PageFormBuilder.readOnlyByPermission(field, instance, httpRequest)
        || (instance instanceof ReadOnlySupplier ros
            && ros.isReadOnly(field.getName(), httpRequest));
  }

  /**
   * Nothing: {@code @Composition}'s store-backed child CRUD is not implemented, and FormFieldFilter
   * keeps such a field out of every form (warning once). A caller that maps it anyway gets an empty
   * element, never a placeholder text (it used to be a literal "Pending").
   */
  private static Component compositionField() {
    return io.mateu.uidl.data.Div.builder().build();
  }

  private static Component buildNestedFormField(
      String prefix,
      Field field,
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
    return HeldForms.within(
        instance,
        httpRequest,
        () ->
            NestedFormFieldBuilder.build(
                prefix,
                field,
                instance,
                baseUrl,
                route,
                consumedRoute,
                initiatorComponentId,
                httpRequest,
                forCreationForm,
                readOnly,
                maxColumns,
                level));
  }

  /**
   * The id of a component holder: the field's name when a rule of the view can hide it
   * ({@code @Hidden("…")}), which is what the rule says. Without one no rule names it and it has
   * none.
   */
  private static String ruledId(String prefix, Field field) {
    var hidden = MetaAnnotations.find(field, io.mateu.uidl.annotations.Hidden.class);
    return hidden == null || hidden.value().isEmpty() ? null : prefix + field.getName();
  }
}
