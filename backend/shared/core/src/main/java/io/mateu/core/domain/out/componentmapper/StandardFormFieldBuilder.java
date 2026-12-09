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
    return FormField.builder()
        .id(getFieldId(field, prefix, readOnly))
        .label(getLabel(field, instance, httpRequest))
        .dataType(getDataType(field))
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
        .readOnly(
            readOnly || PageFormBuilder.isReadOnly(field, instance, forCreationForm, httpRequest))
        .options(getOptions(field, instance, httpRequest))
        .treeLeavesOnly(
            io.mateu.core.infra.reflection.MetaAnnotations.isPresent(
                    field, io.mateu.uidl.annotations.TreeSelect.class)
                && io.mateu.core.infra.reflection.MetaAnnotations.find(
                        field, io.mateu.uidl.annotations.TreeSelect.class)
                    .leavesOnly())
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
