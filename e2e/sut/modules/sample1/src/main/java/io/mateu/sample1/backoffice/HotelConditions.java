package io.mateu.sample1.backoffice;

import io.mateu.uidl.annotations.Inline;
import io.mateu.uidl.annotations.Tab;

/**
 * The Conditions tab of the reference screen: a strip of sub-tabs — Prices (a level), Allotment (a
 * level built when its tab is opened, A5) and Offers (an island saved by the record's Save, A2).
 */
public class HotelConditions {

  @Tab(value = "Prices", key = "prices")
  public HotelPrices prices = new HotelPrices();

  @Tab(value = "Allotment", key = "allotment", load = Tab.Load.ON_OPEN)
  public HotelAllotment allotment = new HotelAllotment();

  @Tab(value = "Offers", key = "offers")
  @Inline(participatesInHostSave = true)
  public HotelOffersView offers = new HotelOffersView();
}
