package io.mateu.explorer.examples.behaviour.capabilitylistings;

import io.mateu.uidl.annotations.SplitCrud;
import io.mateu.uidl.annotations.Title;

/**
 * The same books with {@code @SplitCrud}: a row opens its record beside the list, and New its form.
 * On a phone it is the list or the record, with a way back.
 */
@SplitCrud
@Title("Books, split")
public class SplitBooks extends Books {}
