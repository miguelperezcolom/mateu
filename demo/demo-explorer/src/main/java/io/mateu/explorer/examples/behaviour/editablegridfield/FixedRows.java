package io.mateu.explorer.examples.behaviour.editablegridfield;

import io.mateu.uidl.annotations.InlineEditing;
import io.mateu.uidl.annotations.NotCreatable;
import io.mateu.uidl.annotations.NotDeletable;
import io.mateu.uidl.annotations.Stereotype;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.data.FieldStereotype;
import java.util.ArrayList;
import java.util.List;

/**
 * {@code @NotCreatable} and {@code @NotDeletable} on a list field: the rows it came with are all
 * there are. Their cells are still edited.
 */
@Title("Room counts")
public class FixedRows {

  @InlineEditing
  @NotCreatable
  @NotDeletable
  @Stereotype(FieldStereotype.grid)
  List<QuoteForm.Line> floors =
      new ArrayList<>(
          List.of(new QuoteForm.Line("First floor", 12, 0), new QuoteForm.Line("Second floor", 8, 0)));
}
