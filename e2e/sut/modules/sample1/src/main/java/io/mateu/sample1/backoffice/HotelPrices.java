package io.mateu.sample1.backoffice;

import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.InlineEditing;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Stereotype;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.data.Dialog;
import io.mateu.uidl.data.FieldStereotype;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.ModelViewComponent;
import io.mateu.uidl.interfaces.HttpRequest;
import jakarta.validation.constraints.NotEmpty;
import java.util.ArrayList;
import java.util.List;

/**
 * Conditions › Prices: a field, an editable grid and the level's OWN action bar. Its actions run on
 * this level ({@code nested-form-action-conditions-prices-applyRate}) with this level's state and
 * its grid's selection.
 */
public class HotelPrices {

  @Label("Season")
  @NotEmpty
  public String season = "";

  @Label("Rates")
  @InlineEditing
  @Stereotype(FieldStereotype.grid)
  public List<HotelRate> rates =
      new ArrayList<>(List.of(new HotelRate("BAR", 120), new HotelRate("NRF", 99)));

  @Toolbar
  @Action(validationRequired = false)
  @Label("Apply rate")
  public Message applyRate(HttpRequest httpRequest) {
    var picked = httpRequest.getSelectedRows("rates", HotelRate.class);
    var codes = picked.stream().map(HotelRate::getCode).toList();
    return new Message(
        "Applied " + (codes.isEmpty() ? "no rate" : String.join(", ", codes)) + " to " + rates.size() + " rates");
  }

  /** Edited only through the Edit rates dialog, which is BOUND to it (A2). */
  @Hidden public HotelRateEditor roomRates = new HotelRateEditor();

  @Toolbar
  @Action(validationRequired = false)
  @Label("Edit rates")
  public Dialog editRates() {
    // bound to roomRates: Apply writes the dialog's tables back into the record's state, nothing
    // is persisted until the record's Save
    return Dialog.builder()
        .id("edit-rates")
        .headerTitle("Edit rates")
        .closeButtonOnHeader(true)
        .bind("roomRates")
        .content(new ModelViewComponent(roomRates))
        .build();
  }
}
