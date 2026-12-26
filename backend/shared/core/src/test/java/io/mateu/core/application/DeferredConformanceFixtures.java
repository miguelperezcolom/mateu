package io.mateu.core.application;

import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.Load;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Card;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.MetricCard;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.data.VerticalLayout;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import java.util.List;

/** The pages of the {@code deferred-*} cases: parts and cells that load after the page. */
public final class DeferredConformanceFixtures {

  private DeferredConformanceFixtures() {}

  // ── deferred-card ───────────────────────────────────────────────────────────

  @SuppressWarnings("unused")
  @UI("/conformance/deferred-card")
  @Title("Operations")
  public static class DeferredCardPage implements ComponentTreeSupplier {
    Integer open;
    Integer closed;

    public void loadKpis() {
      open = 3;
      closed = 12;
    }

    @Override
    public String style() {
      return null;
    }

    @Override
    public Component component(HttpRequest httpRequest) {
      return new VerticalLayout(
          io.mateu.uidl.data.Load.source("incidents-of-today")
              .into("incidents")
              .placeholder("spinner")
              .part(
                  Card.builder()
                      .id("incidents-card")
                      .title(new Text("Incidents"))
                      .content(new Text("${state.incidents}"))
                      .build()),
          io.mateu.uidl.data.Load.action("loadKpis")
              .into("open", "closed")
              .part(
                  MetricCard.builder()
                      .id("tickets")
                      .title("Tickets")
                      .value("${state.open}")
                      .build()));
    }
  }

  // ── deferred-column, deferred-column-stale ──────────────────────────────────

  public record Customer(String id) {}

  public record Order(
      String id,
      Customer customer,
      @Load(
              source = "customer",
              url = "/customers/${row.customer.id}",
              proxy = true,
              valuePath = "name")
          String customerName) {}

  @UI("/conformance/deferred-column")
  @Title("Orders")
  public static class OrdersListing implements Listing<Order> {
    @Override
    public ListingData<Order> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.from(
          List.of(
              new Order("O-1", new Customer("C-7"), null),
              new Order("O-2", new Customer("C-9"), null)));
    }
  }

  // ── deferred-column-batch ───────────────────────────────────────────────────

  public record BatchOrder(
      String id,
      Customer customer,
      @Load(
              url = "/customers?ids=${ids}",
              proxy = true,
              batchKey = "id",
              batchRowKey = "customer.id",
              valuePath = "name")
          String customerName) {}

  @UI("/conformance/deferred-column-batch")
  @Title("Orders")
  public static class BatchOrdersListing implements Listing<BatchOrder> {
    @Override
    public ListingData<BatchOrder> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.from(
          List.of(
              new BatchOrder("O-1", new Customer("C-7"), null),
              new BatchOrder("O-2", new Customer("C-9"), null),
              new BatchOrder("O-3", new Customer("C-7"), null)));
    }
  }

  // ── deferred-hidden: what the caller may not see ────────────────────────────

  @SuppressWarnings("unused")
  @UI("/conformance/deferred-hidden")
  @Title("Team")
  public static class DeferredHiddenPage {
    String team = "Eight";

    @EyesOnly(roles = "payroll")
    @Load(url = "/salaries/total", proxy = true, resultPath = "total")
    Component salaries =
        Card.builder().id("salaries").title(new Text("Salaries")).content(new Text("")).build();
  }

  public record Employee(
      String id,
      @EyesOnly(roles = "payroll") String taxId,
      @Load(url = "/taxpayers/${row.taxId}", proxy = true, valuePath = "name") String taxpayer) {}

  @UI("/conformance/deferred-hidden-listing")
  @Title("Employees")
  public static class EmployeesListing implements Listing<Employee> {
    @Override
    public ListingData<Employee> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.from(List.of(new Employee("E-1", "T-1", null)));
    }
  }
}
