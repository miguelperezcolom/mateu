package io.mateu.core.domain.out.fragmentmapper.mappers;

import io.mateu.core.domain.out.componentmapper.TranslatorContext;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.data.Validation;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Negative;
import jakarta.validation.constraints.NegativeOrZero;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

final class ConstraintValidationMapper {

  static List<Validation> getValidationsWithFieldPrefix(String prefix, Field field) {
    return getValidationsWithFieldPrefix(prefix, field, null);
  }

  /**
   * The same, with a field rule by scope's {@code required} applied: {@code false} leaves the
   * required constraints ({@code @NotNull}, {@code @NotEmpty}, {@code @NotBlank}) out, {@code true}
   * adds the required check {@code @NotEmpty} would when the field declares none.
   */
  static List<Validation> getValidationsWithFieldPrefix(
      String prefix, Field field, Boolean requiredOverride) {
    var validations = constraintValidations(prefix, field, !Boolean.FALSE.equals(requiredOverride));
    if (Boolean.TRUE.equals(requiredOverride) && !declaresRequired(field)) {
      validations.add(
          Validation.builder()
              .fieldId(prefix + field.getName())
              .condition(requiredOf(field, prefix + field.getName()))
              .message(requiredMessage())
              .build());
    }
    return validations;
  }

  /** Whether the field declares a required constraint ({@code @NotNull/@NotEmpty/@NotBlank}). */
  static boolean declaresRequired(Field field) {
    return MetaAnnotations.isPresent(field, NotNull.class)
        || MetaAnnotations.isPresent(field, NotEmpty.class)
        || MetaAnnotations.isPresent(field, NotBlank.class);
  }

  /** The message of a field made required by a field rule: {@code @NotEmpty}'s default. */
  static String requiredMessage() {
    return TranslatorContext.translate(cannotBeEmpty());
  }

  private static List<Validation> constraintValidations(
      String prefix, Field field, boolean includeRequired) {
    List<Validation> validations = new ArrayList<>();
    if (MetaAnnotations.isPresent(field, Size.class)) {
      Arrays.stream(field.getAnnotationsByType(Size.class))
          .forEach(
              annotation -> {
                if (annotation.min() > 0) {
                  validations.add(
                      Validation.builder()
                          .fieldId(prefix + field.getName())
                          .condition(sized(prefix + field.getName(), ">= " + annotation.min()))
                          .message(sizeMessage(annotation))
                          .build());
                }
                if (annotation.max() < Integer.MAX_VALUE) {
                  validations.add(
                      Validation.builder()
                          .fieldId(prefix + field.getName())
                          .condition(sized(prefix + field.getName(), "<= " + annotation.max()))
                          .message(sizeMessage(annotation))
                          .build());
                }
              });
    }
    if (MetaAnnotations.isPresent(field, Min.class)) {
      long minValue = MetaAnnotations.find(field, Min.class).value();
      validations.add(
          Validation.builder()
              .fieldId(prefix + field.getName())
              .condition(absentOr(prefix + field.getName(), ">= " + minValue))
              .message(minMessage(MetaAnnotations.find(field, Min.class)))
              .build());
    }
    if (MetaAnnotations.isPresent(field, Max.class)) {
      long maxValue = MetaAnnotations.find(field, Max.class).value();
      validations.add(
          Validation.builder()
              .fieldId(prefix + field.getName())
              .condition(absentOr(prefix + field.getName(), "<= " + maxValue))
              .message(maxMessage(MetaAnnotations.find(field, Max.class)))
              .build());
    }
    if (MetaAnnotations.isPresent(field, Pattern.class)) {
      validations.add(
          Validation.builder()
              .fieldId(prefix + field.getName())
              .condition(
                  "state['"
                      + prefix
                      + field.getName()
                      + "'] == null || state['"
                      + prefix
                      + field.getName()
                      + "'] === '' || /"
                      + MetaAnnotations.find(field, Pattern.class).regexp()
                      + "/.test(state['"
                      + prefix
                      + field.getName()
                      + "'])")
              .message(patternMessage(MetaAnnotations.find(field, Pattern.class)))
              .build());
    }
    var key = prefix + field.getName();
    var email = MetaAnnotations.find(field, Email.class);
    if (email != null) {
      validations.add(
          Validation.builder()
              .fieldId(key)
              .condition(matchesOrAbsent(key, emailRegexps(email)))
              .message(emailMessage(email))
              .build());
    }
    var positive = MetaAnnotations.find(field, Positive.class);
    if (positive != null) {
      validations.add(bound(key, "> 0", positiveMessage(positive)));
    }
    var positiveOrZero = MetaAnnotations.find(field, PositiveOrZero.class);
    if (positiveOrZero != null) {
      validations.add(bound(key, ">= 0", positiveOrZeroMessage(positiveOrZero)));
    }
    var negative = MetaAnnotations.find(field, Negative.class);
    if (negative != null) {
      validations.add(bound(key, "< 0", negativeMessage(negative)));
    }
    var negativeOrZero = MetaAnnotations.find(field, NegativeOrZero.class);
    if (negativeOrZero != null) {
      validations.add(bound(key, "<= 0", negativeOrZeroMessage(negativeOrZero)));
    }
    var decimalMin = MetaAnnotations.find(field, DecimalMin.class);
    if (decimalMin != null) {
      validations.add(
          bound(
              key,
              (decimalMin.inclusive() ? ">= " : "> ") + jsNumber(decimalMin.value()),
              decimalMinMessage(decimalMin)));
    }
    var decimalMax = MetaAnnotations.find(field, DecimalMax.class);
    if (decimalMax != null) {
      validations.add(
          bound(
              key,
              (decimalMax.inclusive() ? "<= " : "< ") + jsNumber(decimalMax.value()),
              decimalMaxMessage(decimalMax)));
    }
    if (includeRequired && MetaAnnotations.isPresent(field, NotEmpty.class)) {
      validations.add(
          Validation.builder()
              .fieldId(prefix + field.getName())
              .condition(requiredOf(field, prefix + field.getName()))
              .message(notEmptyMessage(MetaAnnotations.find(field, NotEmpty.class)))
              .build());
    }
    if (includeRequired && MetaAnnotations.isPresent(field, NotBlank.class)) {
      validations.add(
          Validation.builder()
              .fieldId(prefix + field.getName())
              .condition(notBlank(prefix + field.getName()))
              .message(notBlankMessage(MetaAnnotations.find(field, NotBlank.class)))
              .build());
    }
    if (includeRequired && MetaAnnotations.isPresent(field, NotNull.class)) {
      validations.add(
          Validation.builder()
              .fieldId(prefix + field.getName())
              .condition(requiredOf(field, prefix + field.getName()))
              .message(notNullMessage(MetaAnnotations.find(field, NotNull.class)))
              .build());
    }
    return validations;
  }

  /**
   * What {@code @Email} accepts on both sides: one {@code @} with something that is neither blank
   * nor another {@code @} on each side. Deliberately as lenient as the Bean Validation reference
   * implementation (which takes {@code a@b}): the client must never refuse an address the server's
   * own validator would let through. An {@code @Email(regexp = …)} must ALSO match.
   */
  static final String EMAIL_REGEXP = "^[^@\\s]+@[^@\\s]+$";

  static List<String> emailRegexps(Email email) {
    var regexps = new ArrayList<String>();
    regexps.add(EMAIL_REGEXP);
    if (email.regexp() != null && !".*".equals(email.regexp())) {
      regexps.add(email.regexp());
    }
    return regexps;
  }

  /** Holds when the value is absent or matches every one of {@code regexps} (JS RegExp.test). */
  static String matchesOrAbsent(String key, List<String> regexps) {
    var ref = "state['" + key + "']";
    var condition = new StringBuilder(ref + " == null || " + ref + " === ''");
    condition.append(" || (");
    for (int i = 0; i < regexps.size(); i++) {
      if (i > 0) {
        condition.append(" && ");
      }
      condition
          .append("/")
          .append(regexps.get(i).replace("/", "\\/"))
          .append("/.test(")
          .append(ref)
          .append(")");
    }
    return condition.append(")").toString();
  }

  private static Validation bound(String key, String comparison, String message) {
    return Validation.builder()
        .fieldId(key)
        .condition(absentOr(key, comparison))
        .message(message)
        .build();
  }

  /** A {@code @DecimalMin}/{@code @DecimalMax} bound as a JS number literal. */
  static String jsNumber(String value) {
    return new java.math.BigDecimal(value.trim()).toPlainString();
  }

  /**
   * The condition of a required field ({@code @NotNull} or {@code @NotEmpty} — the ports have one
   * "required" marker, so both read the same): a value, which a cleared input ({@code ''}), an
   * absent key and an empty list are not — but {@code 0} and {@code false} ARE. The old condition,
   * a bare {@code state['x']}, is falsy for both, so a required count of 0 or a required yes/no
   * left at "no" could never be submitted.
   */
  /**
   * The required condition of this field: a multilingual one ({@code @Multilingual}) needs a text
   * in its MAIN language (the first one), not just any entry in its map.
   */
  static String requiredOf(java.lang.reflect.Field field, String key) {
    if (MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.Multilingual.class)) {
      var main = io.mateu.core.infra.multilingual.MultilingualLanguages.of(field, null).get(0);
      var ref = "state['" + key + "']['" + main.replace("'", "") + "']";
      return "state['" + key + "'] != null && " + ref + " != null && /\\S/.test(" + ref + ")";
    }
    return required(key);
  }

  static String required(String key) {
    var ref = "state['" + key + "']";
    return ref
        + " != null && "
        + ref
        + " !== '' && ("
        + ref
        + ".length === undefined || "
        + ref
        + ".length > 0)";
  }

  /**
   * The condition of a {@code @NotBlank} field: a required value ({@link #required}) holding at
   * least one character that is not whitespace — so {@code " "} is refused like {@code ""}. A
   * regexp rather than {@code .trim()}: every renderer's evaluator runs a regexp literal, and a
   * value that is not text (which {@code @NotBlank} does not apply to) still passes, as {@code "0"}
   * does.
   */
  static String notBlank(String key) {
    return required(key) + " && /\\S/.test(state['" + key + "'])";
  }

  /**
   * A bound that only applies to a value: Bean Validation reads null as valid for {@code @Min} /
   * {@code @Max} (requiring it is {@code @NotNull}'s job), so an optional bounded number left empty
   * must pass — it was rejected because {@code null >= 1} is false.
   */
  static String absentOr(String key, String comparison) {
    var ref = "state['" + key + "']";
    return ref + " == null || " + ref + " === '' || " + ref + " " + comparison;
  }

  /**
   * A {@code @Size} bound — like every condition here, one that HOLDS when the value is valid. It
   * used to read {@code state['x'] && state['x'].length < 3}, which holds for a value that is too
   * SHORT: the client passed "ab" (which the server then refused) and refused "abcd". An absent
   * value and one with no length (a number) pass, as on the server ({@link ServerConstraintCheck}).
   */
  static String sized(String key, String comparison) {
    var ref = "state['" + key + "']";
    return ref
        + " == null || "
        + ref
        + " === '' || "
        + ref
        + ".length === undefined || "
        + ref
        + ".length "
        + comparison;
  }

  static String sizeMessage(Size annotation) {
    return message(
        annotation,
        annotation
            .message()
            .replace(
                "{jakarta.validation.constraints.Size.message}",
                "Size must be between " + annotation.min() + " and " + annotation.max()));
  }

  static String minMessage(Min annotation) {
    return message(
        annotation,
        annotation
            .message()
            .replace(
                "{jakarta.validation.constraints.Min.message}",
                "Must be at least " + annotation.value()));
  }

  static String maxMessage(Max annotation) {
    return message(
        annotation,
        annotation
            .message()
            .replace(
                "{jakarta.validation.constraints.Max.message}",
                "Must be at most " + annotation.value()));
  }

  static String patternMessage(Pattern annotation) {
    return message(
        annotation,
        annotation
            .message()
            .replace("{jakarta.validation.constraints.Pattern.message}", "Invalid format"));
  }

  // The constraints below speak the validator's own words — "must be a well-formed email address",
  // in the request's language — the same text the bean validator gives where the server runs it
  // (the CRUD's edit drawer, DrawerFormValidator). Only @DecimalMin/@DecimalMax, whose built-in
  // message needs EL (excluded from core), are worded here, in the validator's English.

  static String emailMessage(Email annotation) {
    return defaulted(
        annotation, annotation.message(), "Email", "must be a well-formed email address");
  }

  static String positiveMessage(Positive annotation) {
    return defaulted(annotation, annotation.message(), "Positive", "must be greater than 0");
  }

  static String positiveOrZeroMessage(PositiveOrZero annotation) {
    return defaulted(
        annotation, annotation.message(), "PositiveOrZero", "must be greater than or equal to 0");
  }

  static String negativeMessage(Negative annotation) {
    return defaulted(annotation, annotation.message(), "Negative", "must be less than 0");
  }

  static String negativeOrZeroMessage(NegativeOrZero annotation) {
    return defaulted(
        annotation, annotation.message(), "NegativeOrZero", "must be less than or equal to 0");
  }

  static String decimalMinMessage(DecimalMin annotation) {
    return defaulted(
        annotation,
        annotation.message(),
        "DecimalMin",
        "must be greater than "
            + (annotation.inclusive() ? "or equal to " : "")
            + annotation.value());
  }

  static String decimalMaxMessage(DecimalMax annotation) {
    return defaulted(
        annotation,
        annotation.message(),
        "DecimalMax",
        "must be less than " + (annotation.inclusive() ? "or equal to " : "") + annotation.value());
  }

  /**
   * The message with the constraint's default template resolved: the app's {@code
   * ValidationMessages}, else the validator's built-in text, in the request's language — else
   * {@code english}.
   */
  private static String defaulted(
      java.lang.annotation.Annotation annotation, String text, String constraint, String english) {
    var key = "jakarta.validation.constraints." + constraint + ".message";
    if (text.contains("{" + key + "}")) {
      var builtIn =
          io.mateu.core.infra.ValidationLocale.defaultMessage(
              key, io.mateu.core.infra.ValidationLocale.of(TranslatorContext.request()));
      text = text.replace("{" + key + "}", builtIn != null ? builtIn : english);
    }
    return message(annotation, text);
  }

  /**
   * Mateu's default text for a required field, in the request's language (it was always English,
   * whatever the Accept-Language — the client's own required check says it in Spanish too).
   */
  private static String cannotBeEmpty() {
    return io.mateu.core.infra.declarative.BuiltInTexts.translate(
        "Cannot be empty", TranslatorContext.request());
  }

  static String notEmptyMessage(NotEmpty annotation) {
    return message(
        annotation,
        annotation
            .message()
            .replace("{jakarta.validation.constraints.NotEmpty.message}", cannotBeEmpty()));
  }

  static String notBlankMessage(NotBlank annotation) {
    return message(
        annotation,
        annotation
            .message()
            .replace("{jakarta.validation.constraints.NotBlank.message}", cannotBeEmpty()));
  }

  static String notNullMessage(NotNull annotation) {
    return message(
        annotation,
        annotation
            .message()
            .replace("{jakarta.validation.constraints.NotNull.message}", cannotBeEmpty()));
  }

  /**
   * A constraint message as the user reads it: its {@code {key}} templates resolved in the
   * REQUEST's language (English when it names none — never the JVM's), then through the Translator.
   * The client's validations and the server's own refusal ({@link ServerConstraintCheck}) both come
   * from here, so they always say the same thing.
   */
  private static String message(java.lang.annotation.Annotation annotation, String text) {
    return TranslatorContext.translate(
        io.mateu.core.infra.ValidationLocale.resolve(
            text,
            annotation,
            io.mateu.core.infra.ValidationLocale.of(TranslatorContext.request())));
  }
}
