package io.mateu.sample1.backoffice;

/** A line of the order of {@link OrderRecord}. */
public class OrderLine {

  public String sku = "";
  public String product = "";
  public int quantity;
  public String status = "Open";

  public OrderLine() {}

  public OrderLine(String sku, String product, int quantity) {
    this.sku = sku;
    this.product = product;
    this.quantity = quantity;
  }

  public String getSku() {
    return sku;
  }

  public void setSku(String sku) {
    this.sku = sku;
  }
}
