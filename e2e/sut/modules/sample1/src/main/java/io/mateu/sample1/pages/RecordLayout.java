package io.mateu.sample1.pages;

import io.mateu.uidl.annotations.KPI;
import io.mateu.uidl.annotations.Section;
import io.mateu.uidl.annotations.Tab;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.StatusType;
import io.mateu.uidl.interfaces.ToneSupplier;

/**
 * A record with key figures, header actions and enough content to scroll
 * (e2e/tests/journeys/record-layout.spec.ts): the tones, the pinned header and the 390 px layout,
 * which only a real browser can measure.
 */
@UI("/layout/record")
@Title("CL-20418 · Ingrid Halvorsen")
public class RecordLayout implements ToneSupplier {

  @KPI public String sale = "1,992.80 €";
  @KPI public String collected = "1,000.00 €";
  @KPI public String pending = "992.80 €";
  @KPI public String margin = "436.40 € · 22 %";

  @Tab("Services")
  @Section("Arrival")
  public String a1 = "", a2 = "", a3 = "", a4 = "", a5 = "", a6 = "", a7 = "", a8 = "", a9 = "";

  @Section("Departure")
  public String d1 = "", d2 = "", d3 = "", d4 = "", d5 = "", d6 = "", d7 = "", d8 = "", d9 = "";

  @Tab("History")
  public String note = "";

  @Toolbar
  public Message addService() {
    return Message.success("Service added");
  }

  @Toolbar
  public Message enterPayment() {
    return Message.success("Payment entered");
  }

  @Toolbar
  public Message sendVoucher() {
    return Message.success("Voucher sent");
  }

  @Toolbar
  public Message sendInvoice() {
    return Message.success("Invoice sent");
  }

  @Override
  public StatusType toneOf(String name) {
    return switch (name) {
      case "pending" -> StatusType.DANGER;
      case "Services" -> StatusType.WARNING;
      default -> null;
    };
  }
}
