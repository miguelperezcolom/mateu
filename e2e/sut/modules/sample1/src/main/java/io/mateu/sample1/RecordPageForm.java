package io.mateu.sample1;

import io.mateu.uidl.annotations.*;
import java.util.List;
import lombok.Getter;
import lombok.Setter;

/**
 * A booking's record page shaped like a back-office view (the "record page spacing" report,
 * 2026-12): four zones of property-list sections with long right-aligned values, a section holding
 * one read-only grid of many columns with long headers, and tabs whose single grid is named like
 * the tab. Zone columns must keep a gutter, headers must not break inside words and a grid named
 * like its section or tab must not repeat the title.
 */
@UI("/record-page")
@Title("Booking 1411569")
@ReadOnly
@Toc
@Zones({
  @Zone(name = "booking", width = "34%"),
  @Zone(name = "sale", width = "22%"),
  @Zone(name = "customer", width = "22%"),
  @Zone(name = "suppliers", width = "22%")
})
@Getter
@Setter
public class RecordPageForm {

  @Section(value = "Booking", zone = "booking", propertyList = true)
  @Label("Locator / Ref.")
  String locatorRef = "1411569 / FBDGXS";

  @Section(value = "Booking", zone = "booking", propertyList = true)
  String agency = "TUI Holland (B2B ONLINE)";

  @Section(value = "Booking", zone = "booking", propertyList = true)
  @Label("Lead name")
  String holder = "Dierikx + 1";

  @Section(value = "Booking", zone = "booking", propertyList = true)
  @Label("Status")
  String warnings = "1st warning: -, Last warning: -, Voucher: -";

  @Section(value = "Booking", zone = "booking", propertyList = true)
  String audit = "IKABRTOVA (06/12/2026 18:48:12), IKABRTOVA (06/12/2026 18:48:12)";

  @Section(value = "Sale", zone = "sale", propertyList = true)
  @Label("RRP")
  String rrp = "--";

  @Section(value = "Sale", zone = "sale", propertyList = true)
  String commission = "0.00";

  @Section(value = "Sale", zone = "sale", propertyList = true)
  String net = "147.00";

  @Section(value = "Sale", zone = "sale", propertyList = true)
  String margin = "147.00";

  @Section(value = "Customer", zone = "customer", propertyList = true)
  String payment = "0.00";

  @Section(value = "Customer", zone = "customer", propertyList = true)
  String pending = "147.00";

  @Section(value = "Customer", zone = "customer", propertyList = true)
  @Label("Pending refund")
  String pendingRefund = "0.00";

  @Section(value = "Suppliers", zone = "suppliers", propertyList = true)
  String paid = "0.00";

  @Section(value = "Suppliers", zone = "suppliers", propertyList = true)
  @Label("Pending reclaim")
  String pendingReclaim = "0.00";

  @Section(value = "Suppliers", zone = "suppliers", propertyList = true)
  String currency = "EUR";

  @Section("Services")
  List<ServiceRow> services =
      List.of(
          new ServiceRow(
              1,
              "htl",
              "HOTEL ARBES/Prague",
              "BB · 1 x DBL",
              "2026-12-14",
              "2026-12-17",
              "OK",
              true,
              "DIRECT",
              "provizion travel",
              true,
              "EUR 147.00",
              "EUR 0.00"));

  @Section("Services")
  @Tab("Booking")
  String locator = "1411569";

  @Section("Services")
  @Tab("Booking")
  @Label("Booking status")
  String status = "OK";

  @Section("Services")
  @Tab("Passengers")
  List<PassengerRow> passengers =
      List.of(new PassengerRow("Dierikx", "Jan", 41), new PassengerRow("Dierikx", "Anna", 39));

  public record ServiceRow(
      int position,
      String type,
      String description,
      String detail,
      @Label("Start") String from,
      @Label("End") String to,
      String status,
      @Label("Mgmt") boolean management,
      String delegation,
      String provider,
      @Label("Conf. Prov") boolean confirmedByProvider,
      String sales,
      String purchase) {}

  public record PassengerRow(String surname, String name, int age) {}
}
