package io.mateu.uidl.annotations;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * The options of a combobox are suggestions, not a closed list: what the user types and is not
 * among them is a value too. On a {@code String} it is the value; on a {@code List<String>} each
 * text typed and confirmed with Enter is one more element (recipients, tags).
 *
 * <pre>{@code
 * @Stereotype(FieldStereotype.combobox)
 * @AllowCustomValue
 * List<String> to;
 * }</pre>
 */
@Retention(RetentionPolicy.RUNTIME)
@Target({ElementType.FIELD, ElementType.ANNOTATION_TYPE})
@Documented
@Experimental("comboboxes that take what is typed (since 3.13)")
public @interface AllowCustomValue {}
