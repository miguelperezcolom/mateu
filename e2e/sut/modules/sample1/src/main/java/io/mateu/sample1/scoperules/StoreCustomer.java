package io.mateu.sample1.scoperules;

import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.data.Message;
import jakarta.validation.constraints.NotEmpty;

/**
 * A customer as each store sees it. Declared once; per site (see {@link StoreFieldRules}):
 * Barcelona requires the tax id, Lisbon hides the loyalty number and does not require the email,
 * and the discount is read-only in every store but Madrid.
 */
public class StoreCustomer {

  @NotEmpty String name;

  String taxId;

  @NotEmpty String email;

  String loyaltyNumber;

  String discount = "0";

  @Button
  Message save() {
    return Message.success("Saved " + name + " (discount " + discount + ")");
  }
}
