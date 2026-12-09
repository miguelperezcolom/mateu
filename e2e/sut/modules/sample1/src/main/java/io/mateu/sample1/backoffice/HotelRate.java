package io.mateu.sample1.backoffice;

import io.mateu.uidl.annotations.Label;

/** A row of the rate tables of the reference screen. */
public class HotelRate {

  @Label("Code")
  public String code = "";

  @Label("Price")
  public int price;

  public HotelRate() {}

  public HotelRate(String code, int price) {
    this.code = code;
    this.price = price;
  }

  public String getCode() {
    return code;
  }

  public void setCode(String code) {
    this.code = code;
  }

  public int getPrice() {
    return price;
  }

  public void setPrice(int price) {
    this.price = price;
  }
}
