package io.mateu.core.domain.out.componentmapper;

import static io.mateu.core.domain.out.componentmapper.FieldMetadataExtractor.*;
import static io.mateu.core.domain.out.componentmapper.FieldTypeMapper.*;

import io.mateu.uidl.data.FormField;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.reflect.Field;

final class StandardFormFieldBuilder {

  static Component build(
      String prefix,
      Field field,
      Object instance,
      HttpRequest httpRequest,
      boolean readOnly,
      boolean forCreationForm) {
    boolean effectivelyReadOnly =
        readOnly || PageFormBuilder.isReadOnly(field, instance, forCreationForm, httpRequest);
    // a READ-ONLY @Status field reads as its badge, in the tones its mappings give each value (an
    // editable one stays the select / text it is)
    boolean statusBadge = effectivelyReadOnly && StatusTones.declares(field);
    return FormField.builder()
        .id(getFieldId(field, prefix, readOnly))
        .label(getLabel(field, instance, httpRequest))
        .dataType(statusBadge ? io.mateu.uidl.data.FieldDataType.status : getDataType(field))
        .tones(statusBadge ? StatusTones.of(field) : null)
        .style(getStyle(field, instance, httpRequest))
        .stereotype(getStereotype(field, instance, httpRequest))
        .required(isRequired(field, instance, httpRequest))
        .sliderMin(getSliderMin(field))
        .sliderMax(getSliderMax(field))
        .min(getMin(field))
        .max(getMax(field))
        .stepButtonsVisible(getStepButtonsVisible(field))
        .remoteCoordinates(getRemoteCoordinates(prefix, field))
        .optionsSource(getOptionsSource(field))
        .readOnly(effectivelyReadOnly)
        .options(getOptions(field, instance, httpRequest))
        .treeLeavesOnly(
            io.mateu.core.infra.reflection.MetaAnnotations.isPresent(
                    field, io.mateu.uidl.annotations.TreeSelect.class)
                && io.mateu.core.infra.reflection.MetaAnnotations.find(
                        field, io.mateu.uidl.annotations.TreeSelect.class)
                    .leavesOnly())
        .allowCustomValue(
            io.mateu.core.infra.reflection.MetaAnnotations.isPresent(
                field, io.mateu.uidl.annotations.AllowCustomValue.class))
        .colspan(getColspan(field, instance, httpRequest))
        .description(getDescription(field, instance, httpRequest))
        .attributes(getAttributes(field))
        .optionsColumns(getOptionsColumns(field))
        .multiline(isMultiline(field))
        .link(getLink(field, instance, httpRequest))
        .fieldActions(FieldActionsReader.buttonsOf(field, prefix))
        .autocomplete(
            io.mateu.core.infra.reflection.MetaAnnotations.isPresent(
                    field, io.mateu.uidl.annotations.Autocomplete.class)
                ? io.mateu.core.infra.reflection.MetaAnnotations.find(
                        field, io.mateu.uidl.annotations.Autocomplete.class)
                    .value()
                : null)
        .build();
  }

  private StandardFormFieldBuilder() {}
}
