package io.mateu.sample1.backoffice;

import io.mateu.core.infra.declarative.orchestrators.editableview.AutoEditableView;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.interfaces.HttpRequest;

/** The Offers island of the reference screen: an editable view saved by the record's Save. */
@Title("Offers")
public class HotelOffersView extends AutoEditableView<HotelOffers> {

  private static volatile String headline = "No offers yet";

  static String stored() {
    return headline;
  }

  @Override
  public HotelOffers load(HttpRequest httpRequest) {
    return new HotelOffers();
  }

  @Override
  public void persist(HotelOffers entity, HttpRequest httpRequest) {
    headline = entity.headline;
  }
}
