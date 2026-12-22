package io.mateu.core.domain.out.componentmapper;

import static io.mateu.uidl.Humanizer.toUpperCaseFirst;

import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.*;
import io.mateu.uidl.data.FieldStereotype;
import io.mateu.uidl.data.NavLink;
import io.mateu.uidl.data.Option;
import io.mateu.uidl.data.RemoteCoordinates;
import io.mateu.uidl.interfaces.ColspanSupplier;
import io.mateu.uidl.interfaces.DescriptionSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.LabelSupplier;
import io.mateu.uidl.interfaces.LinkSupplier;
import io.mateu.uidl.interfaces.OptionsSupplier;
import io.mateu.uidl.interfaces.RequiredSupplier;
import io.mateu.uidl.interfaces.StyleSupplier;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import java.lang.reflect.AnnotatedElement;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.math.BigInteger;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

public class FieldMetadataExtractor {

  public static String getLabel(AnnotatedElement fieldOrMethod) {
    if (MetaAnnotations.isPresent(fieldOrMethod, Label.class)) {
      return TranslatorContext.translate(MetaAnnotations.find(fieldOrMethod, Label.class).value());
    }
    if (fieldOrMethod instanceof Field field) {
      return TranslatorContext.translate(toUpperCaseFirst(field.getName()));
    }
    if (fieldOrMethod instanceof Method method) {
      return TranslatorContext.translate(toUpperCaseFirst(method.getName()));
    }
    return "Not a field nor a method";
  }

  public static String getLabel(Field field, Object instance, HttpRequest httpRequest) {
    if (instance instanceof LabelSupplier labelSupplier) {
      var supplied = labelSupplier.label(field.getName(), httpRequest);
      if (supplied != null && !supplied.isEmpty()) {
        return supplied;
      }
    }
    return getLabel((AnnotatedElement) field);
  }

  public static String getFieldId(Field field, String prefix, boolean readOnly) {
    if (readOnly && MetaAnnotations.isPresent(field, Lookup.class)) {
      return prefix + field.getName() + "-label";
    }
    if (readOnly && MetaAnnotations.isPresent(field, Searchable.class)) {
      return prefix + field.getName() + "-label";
    }
    return prefix + field.getName();
  }

  static int getColspan(Field field) {
    if (MetaAnnotations.isPresent(field, Colspan.class)) {
      return MetaAnnotations.find(field, Colspan.class).value();
    }
    return 1;
  }

  static int getColspan(Field field, Object instance, HttpRequest httpRequest) {
    if (instance instanceof ColspanSupplier colspanSupplier) {
      var supplied = colspanSupplier.colspan(field.getName(), httpRequest);
      if (supplied > 0) {
        return supplied;
      }
    }
    return getColspan(field);
  }

  static String getStyle(Field field, Object instance, HttpRequest httpRequest) {
    if (instance instanceof StyleSupplier styleSupplier) {
      var supplied = styleSupplier.style(field.getName(), httpRequest);
      if (supplied != null && !supplied.isEmpty()) {
        return supplied;
      }
    }
    if (MetaAnnotations.isPresent(field, Style.class)) {
      return MetaAnnotations.find(field, Style.class).value();
    }
    return "";
  }

  static String getDescription(Field field, Object instance, HttpRequest httpRequest) {
    if (instance instanceof DescriptionSupplier descriptionSupplier) {
      var supplied = descriptionSupplier.description(field.getName(), httpRequest);
      if (supplied != null && !supplied.isEmpty()) {
        return supplied;
      }
    }
    if (MetaAnnotations.isPresent(field, Help.class)) {
      return MetaAnnotations.find(field, Help.class).value();
    }
    return "";
  }

  static NavLink getLink(Field field, Object instance, HttpRequest httpRequest) {
    if (instance instanceof LinkSupplier linkSupplier) {
      var supplied = linkSupplier.link(field.getName(), httpRequest);
      if (supplied != null) {
        return supplied;
      }
    }
    if (MetaAnnotations.isPresent(field, LinkTo.class)) {
      var linkTo = MetaAnnotations.find(field, LinkTo.class);
      return NavLink.builder()
          .href(linkTo.value())
          .icon(linkTo.icon())
          .title(linkTo.title())
          .target(linkTo.target())
          .build();
    }
    return null;
  }

  static Map<String, String> getAttributes(Field field) {
    var attributes = new java.util.LinkedHashMap<String, String>();
    if (MetaAnnotations.isPresent(field, DivStyle.class)) {
      attributes.put("divStyle", MetaAnnotations.find(field, DivStyle.class).value());
    }
    // @FileUpload(accept=".csv"): the file input's accept attribute travels in the field's
    // generic attributes map — no dedicated wire field needed.
    if (MetaAnnotations.isPresent(field, FileUpload.class)) {
      var upload = MetaAnnotations.find(field, FileUpload.class);
      var accept = upload.accept();
      if (accept != null && !accept.isEmpty()) {
        attributes.put("accept", accept);
      }
      // the upload options (design/uploads/file-uploads-contract.md §1); the server adds the
      // ticket when the field is mapped (UploadAttributes)
      if (upload.maxBytes() > 0) {
        attributes.put("maxBytes", String.valueOf(upload.maxBytes()));
      }
      if (upload.multiple()
          || field.getType().isArray()
          || java.util.Collection.class.isAssignableFrom(field.getType())) {
        attributes.put("multiple", "true");
      }
      if (upload.storage() != null && !upload.storage().isBlank()) {
        attributes.put("storage", upload.storage());
      }
    }
    // @Multilingual: its own languages (else the application's, added per request by
    // MultilingualAttributes) and how it is drawn
    var multilingual = MetaAnnotations.find(field, io.mateu.uidl.annotations.Multilingual.class);
    if (multilingual != null) {
      if (multilingual.languages().length > 0) {
        attributes.put("languages", String.join(",", multilingual.languages()));
      }
      if (multilingual.multiline()) {
        attributes.put("multiline", "true");
      }
      if (multilingual.autoTranslate()) {
        attributes.put("autoTranslate", "true");
      }
      if (!multilingual.translatable()) {
        attributes.put("translatable", "false");
      }
    }
    return attributes;
  }

  public static boolean isRequired(Field field, Object instance, HttpRequest httpRequest) {
    // a field rule by scope (FieldOverrideStore) wins over the declaration, both ways
    var override = io.mateu.core.domain.FieldRuleOverrides.of(field, instance, httpRequest);
    if (override.required() != null) {
      return override.required();
    }
    return MetaAnnotations.isPresent(field, NotNull.class)
        || MetaAnnotations.isPresent(field, NotEmpty.class)
        || MetaAnnotations.isPresent(field, NotBlank.class)
        || (instance instanceof RequiredSupplier rs && rs.isRequired(field.getName(), httpRequest));
  }

  static Double getMin(Field field) {
    if (MetaAnnotations.isPresent(field, Min.class)) {
      return (double) MetaAnnotations.find(field, Min.class).value();
    }
    return null;
  }

  static Double getMax(Field field) {
    if (MetaAnnotations.isPresent(field, Max.class)) {
      return (double) MetaAnnotations.find(field, Max.class).value();
    }
    return null;
  }

  static boolean getStepButtonsVisible(Field field) {
    return int.class.equals(field.getType())
        || Integer.class.equals(field.getType())
        || long.class.equals(field.getType())
        || Long.class.equals(field.getType())
        || BigInteger.class.equals(field.getType());
  }

  static int getSliderMin(Field field) {
    if (MetaAnnotations.isPresent(field, SliderMin.class)) {
      return MetaAnnotations.find(field, SliderMin.class).value();
    }
    return 0;
  }

  static int getSliderMax(Field field) {
    if (MetaAnnotations.isPresent(field, SliderMax.class)) {
      return MetaAnnotations.find(field, SliderMax.class).value();
    }
    return 100;
  }

  static RemoteCoordinates getRemoteCoordinates(String prefix, Field field) {
    if (MetaAnnotations.isPresent(field, Lookup.class)) {
      return RemoteCoordinates.builder().action("search-" + prefix + field.getName()).build();
    }
    return null;
  }

  /**
   * A client-side external options source when the field carries {@code @RestOptions} — the
   * renderer fetches the endpoint directly and maps the JSON into the select's options. Null
   * otherwise.
   */
  static io.mateu.uidl.data.RestDataSource getOptionsSource(Field field) {
    if (!MetaAnnotations.isPresent(field, RestOptions.class)) {
      return null;
    }
    RestOptions a = MetaAnnotations.find(field, RestOptions.class);
    Map<String, String> headers = new java.util.LinkedHashMap<>();
    for (String h : a.headers()) {
      int i = h.indexOf(':');
      if (i > 0) {
        headers.put(h.substring(0, i).trim(), h.substring(i + 1).trim());
      }
    }
    // When the field references a catalogue source by `ref`, the mapping paths must come from that
    // entry — so leave them BLANK here rather than baking in the annotation defaults
    // ("value"/"label"),
    // which are not blank and would win over the catalogue in resolveRestSource (url/itemsPath
    // already
    // default to blank and resolve correctly; only valuePath/labelPath had non-blank defaults). An
    // explicitly-set mapping path still overrides, exactly as for an inline url.
    var byRef = a.source() != null && !a.source().isBlank();
    var valuePath = byRef && "value".equals(a.valuePath()) ? "" : a.valuePath();
    var labelPath = byRef && "label".equals(a.labelPath()) ? "" : a.labelPath();
    return io.mateu.uidl.data.RestDataSource.builder()
        .ref(a.source())
        .url(a.url())
        .method(io.mateu.core.domain.DeclaredRestMethod.of(a.source(), a.method(), "GET"))
        .headers(headers)
        .body(a.body())
        .itemsPath(a.itemsPath())
        .valuePath(valuePath)
        .labelPath(labelPath)
        .proxy(a.proxy())
        .build();
  }

  static List<Option> getOptions(Field field, Object instance, HttpRequest httpRequest) {
    // supports() scopes a supplier to the fields it answers for — honoured here as it is for grid
    // cell editors, or a view feeding one select would replace every enum's constants.
    if (instance instanceof OptionsSupplier optionsSupplier
        && optionsSupplier.supports(field.getType(), field.getName(), field.getDeclaringClass())) {
      var supplied = optionsSupplier.options(field.getName(), httpRequest);
      if (supplied != null && !supplied.isEmpty()) {
        return supplied;
      }
    }
    if (field.getType().isEnum()) {
      return enumOptions(field.getType());
    }
    if (ChoiceCollections.isChoiceCollection(field)) {
      return enumOptions(ChoiceCollections.elementEnum(field));
    }
    if (MetaAnnotations.isPresent(field, Lookup.class)
        && SHOWS_EVERY_OPTION.contains(
            FieldTypeMapper.getStereotype(field, instance, httpRequest))) {
      return lookupOptions(field, instance, httpRequest);
    }
    return new ArrayList<>();
  }

  /**
   * The widgets that show every option at once, and so read the field's static {@code options}
   * instead of searching as the user types. A {@code @Lookup} serves its options on demand, through
   * the {@code search-<field>} action only the combo box calls — rendered as one of these it
   * painted an empty group.
   */
  private static final java.util.Set<FieldStereotype> SHOWS_EVERY_OPTION =
      java.util.EnumSet.of(
          FieldStereotype.checkbox,
          FieldStereotype.radio,
          FieldStereotype.select,
          FieldStereotype.listBox,
          FieldStereotype.choice,
          FieldStereotype.multiSelect);

  /** How many options a lookup shown whole may bring; a longer list wants the combo box. */
  static final int MAX_LOOKUP_OPTIONS_SHOWN = 100;

  private static List<Option> lookupOptions(Field field, Object instance, HttpRequest httpRequest) {
    var supplier =
        io.mateu.core.infra.declarative.orchestrators.crud.DataLayer.getLookupOptionsSupplier(
            instance, field);
    if (supplier == null) {
      return new ArrayList<>();
    }
    var found =
        supplier.search(
            field.getName(),
            "",
            new io.mateu.uidl.data.Pageable(0, MAX_LOOKUP_OPTIONS_SHOWN, List.of()),
            httpRequest);
    if (found == null || found.page() == null || found.page().content() == null) {
      return new ArrayList<>();
    }
    return new ArrayList<>(found.page().content());
  }

  /**
   * What an enum constant is called on screen: its {@code @Label}; else its {@code toString()} when
   * the enum overrides it (a display name the developer already wrote); else its name humanized
   * ({@code CHECK_OUT} → "Check out"). Showing the raw constant made a @Label necessary on every
   * constant of every enum — the biggest single source of annotations in the demo corpus.
   */
  public static String enumLabel(Object constant) {
    var e = (Enum<?>) constant;
    try {
      var label = MetaAnnotations.find(e.getDeclaringClass().getField(e.name()), Label.class);
      if (label != null) {
        return TranslatorContext.translate(label.value());
      }
    } catch (NoSuchFieldException ignored) {
      // not reachable for a real constant
    }
    if (!e.name().equals(e.toString())) {
      return TranslatorContext.translate(e.toString());
    }
    return TranslatorContext.translate(io.mateu.uidl.Humanizer.toUpperCaseFirst(e.name()));
  }

  /** One option per constant of {@code enumType}, honouring per-constant @Label/@Icon. */
  static List<Option> enumOptions(Class<?> enumType) {
    List<Option> options = new ArrayList<>();
    for (Object enumConstant : enumType.getEnumConstants()) {
      try {
        Field enumField = enumType.getField(((Enum<?>) enumConstant).name());
        String labelValue = enumLabel(enumConstant);
        Icon icon = MetaAnnotations.find(enumField, Icon.class);
        options.add(
            Option.builder()
                // the constant NAME: what the state holds and the server parses back — a toString()
                // override is display text, and only the label
                .value(((Enum<?>) enumConstant).name())
                .label(labelValue)
                .icon(icon != null ? icon.value().iconName : null)
                .build());
      } catch (NoSuchFieldException e) {
        throw new RuntimeException(e);
      }
    }
    return options;
  }

  static int getOptionsColumns(Field field) {
    if (MetaAnnotations.isPresent(field, OptionsLayout.class)) {
      return MetaAnnotations.find(field, OptionsLayout.class).columns();
    }
    return 1;
  }

  static boolean isMultiline(Field field) {
    return MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.Multiline.class)
        || MetaAnnotations.isPresent(
            field.getDeclaringClass(), io.mateu.uidl.annotations.Multiline.class);
  }
}
