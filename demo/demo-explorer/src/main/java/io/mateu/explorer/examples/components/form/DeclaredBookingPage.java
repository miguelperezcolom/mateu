package io.mateu.explorer.examples.components.form;

import io.mateu.uidl.annotations.BadgeInHeader;
import io.mateu.uidl.annotations.FormLayout;
import io.mateu.uidl.annotations.KPI;
import io.mateu.uidl.annotations.Overline;
import io.mateu.uidl.annotations.Subtitle;
import io.mateu.uidl.annotations.Timestamp;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.data.ButtonStyle;
import io.mateu.uidl.data.Message;

/** The page DECLARED: fields are the form; annotations put some of them in its header. */
@Overline("Reservations")
@Title("Booking HB-20431")
@Subtitle("Lucía Fernández · 3 nights · Deluxe sea view")
@FormLayout(columns = 2)
public class DeclaredBookingPage {

  @Timestamp("Last updated")
  public String updated = "8 Nov 2026, 10:42";

  @BadgeInHeader(color = "success")
  public String status = "Confirmed";

  @BadgeInHeader(color = "contrast")
  public String payment = "Prepaid";

  @KPI public String arrival = "14 Nov 2026";

  @KPI public String total = "€ 1,284.00";

  public String guest = "Lucía Fernández";

  public int adults = 2;

  @Toolbar(buttonStyle = ButtonStyle.primary)
  public Message sendConfirmation() {
    return Message.success("Confirmation sent to lucia.fernandez@example.com");
  }
}
