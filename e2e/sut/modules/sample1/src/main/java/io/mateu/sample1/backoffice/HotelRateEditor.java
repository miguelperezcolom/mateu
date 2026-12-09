package io.mateu.sample1.backoffice;

import io.mateu.uidl.annotations.InlineEditing;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Stereotype;
import io.mateu.uidl.annotations.Tab;
import io.mateu.uidl.data.FieldStereotype;
import java.util.ArrayList;
import java.util.List;

/** The dialog of the reference screen: tabs, each holding an editable table. */
public class HotelRateEditor {

  @Tab(value = "Double room", key = "double")
  @Label("Double room rates")
  @InlineEditing
  @Stereotype(FieldStereotype.grid)
  public List<HotelRate> doubleRoom = new ArrayList<>(List.of(new HotelRate("BAR", 120)));

  @Tab(value = "Single room", key = "single")
  @Label("Single room rates")
  @InlineEditing
  @Stereotype(FieldStereotype.grid)
  public List<HotelRate> singleRoom = new ArrayList<>(List.of(new HotelRate("BAR", 90)));
}
