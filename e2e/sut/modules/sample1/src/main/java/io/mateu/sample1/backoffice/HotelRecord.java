package io.mateu.sample1.backoffice;

import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.Tab;
import io.mateu.uidl.annotations.Stereotype;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.data.FieldStereotype;
import io.mateu.uidl.data.Message;
import jakarta.validation.constraints.NotEmpty;

/**
 * The deep-nesting REFERENCE SCREEN (design/backoffice-components.md A7) — neutral on purpose, so
 * every renderer and backend is measured against the same shape:
 *
 * <pre>
 * record (Hotel)
 *  › tabs         General | Conditions | Notes
 *    › sub-tabs   Conditions: Prices | Allotment | Offers (an empty level)
 *      › level    Prices: a field, an editable grid, its OWN action bar (Apply rate, Edit rates…)
 *                 Allotment: a calendar, its legend and its own action bar
 *        › dialog Edit rates…: tabs (Double | Single), each an editable table
 * </pre>
 *
 * Every tab has a key, so the URL carries the tab path after the record:
 * {@code /backoffice/hotel/42/conditions/prices} opens Conditions › Prices on a fresh load (A4).
 * Save validates the whole record: an empty Season (in Conditions › Prices) refuses it and the
 * renderer opens that tab before focusing the field (A3). A level's buttons run on that level, with
 * its state and its grid's selection (A6).
 */
@Title("Hotel")
public class HotelRecord {

  public String id;

  @Tab(value = "General", key = "general")
  @NotEmpty
  public String name = "Hotel Reference";

  @Tab(value = "General", key = "general")
  public String category = "4 stars";

  @Tab(value = "Conditions", key = "conditions")
  public HotelConditions conditions = new HotelConditions();

  @Tab(value = "Notes", key = "notes")
  @Stereotype(FieldStereotype.textarea)
  public String notes = "";

  @Toolbar
  @Action(validationRequired = true)
  public Message save() {
    // the Offers island was saved first, with what the user typed (A2)
    var single = conditions.prices.roomRates.singleRoom;
    return new Message(
        "Saved "
            + name
            + " (season "
            + conditions.prices.season
            + ", single "
            + (single.isEmpty() ? "-" : single.get(0).getPrice())
            + ", offers: "
            + HotelOffersView.stored()
            + ")");
  }
}
