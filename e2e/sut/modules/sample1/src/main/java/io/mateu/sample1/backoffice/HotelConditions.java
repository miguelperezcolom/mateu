package io.mateu.sample1.backoffice;

import io.mateu.uidl.annotations.Tab;

/** The Conditions tab of the reference screen: a strip of sub-tabs, one of them empty. */
public class HotelConditions {

  @Tab(value = "Prices", key = "prices")
  public HotelPrices prices = new HotelPrices();

  @Tab(value = "Allotment", key = "allotment")
  public HotelAllotment allotment = new HotelAllotment();

  @Tab(value = "Offers", key = "offers")
  public HotelOffers offers = new HotelOffers();
}
