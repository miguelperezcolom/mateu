package io.mateu.sample1.backoffice;

/**
 * Conditions › Offers: an island with its OWN persistence that takes part in the record's Save
 * (design/backoffice-components.md A2, {@code @Inline(participatesInHostSave = true)} on the field
 * holding {@link HotelOffersView}). It shows its editor without its own Save; the record's Save
 * saves it, with what the user typed, before the record itself.
 */
public class HotelOffers {

  public String id = "42";

  public String headline = HotelOffersView.stored();
}
