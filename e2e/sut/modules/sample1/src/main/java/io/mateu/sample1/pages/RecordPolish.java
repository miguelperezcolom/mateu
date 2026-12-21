package io.mateu.sample1.pages;

import io.mateu.uidl.annotations.FormLayout;
import io.mateu.uidl.annotations.KPI;
import io.mateu.uidl.annotations.MasterDetail;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Amount;
import io.mateu.uidl.data.BannerTheme;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.PageBanner;
import io.mateu.uidl.interfaces.BannerSupplier;
import jakarta.validation.constraints.NotEmpty;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

/**
 * A record whose details are read off the screen (e2e/tests/journeys/record-polish.spec.ts): a
 * warning in the dark theme, a date and an amount as key figures, a question about cancelling, a
 * date with its time in one column, and a row whose id is the user's.
 */
@UI("/polish/record")
@Title("Booking BK-20418")
@FormLayout(columns = 3)
public class RecordPolish implements BannerSupplier {

  public static class Room {
    @NotEmpty public String id;
    public String name;
  }

  @KPI public LocalDate departure = LocalDate.of(2027, 5, 3);
  @KPI public Amount total = new Amount("EUR", 1552);

  public LocalDateTime pickUp = LocalDateTime.of(2027, 5, 3, 9, 30);
  public String pickUpPlace = "Hotel lobby";
  public String notes = "";

  @MasterDetail(minHeightWhenDetailVisible = "16rem")
  public List<Room> rooms = List.of();

  @Override
  public List<PageBanner> banners() {
    return List.of(
        new PageBanner(BannerTheme.WARNING, "Travel documents missing", "Two passengers have none."));
  }

  @Toolbar(confirm = "The suppliers will be told.")
  public Message cancelBooking() {
    return Message.success("Booking cancelled");
  }
}
