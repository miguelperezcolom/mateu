package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;
import lombok.Builder;

/**
 * The icon a listing cell shows for one value ({@code GridColumn.icons}): a Mateu icon name, its
 * tone (success | warning | danger | info | neutral; null = text colour) and its accessible label
 * (null = the value). Since 3.0.23.
 */
@Builder
@Experimental("icon by value (3.0.23)")
public record IconSpec(String icon, String tone, String label) {}
