package io.mateu.core.infra.declarative.orchestrators.generaloverview;

import io.mateu.uidl.annotations.Colspan;
import io.mateu.uidl.annotations.Experimental;
import io.mateu.uidl.annotations.Internal;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.data.EmptyState;
import io.mateu.uidl.data.GeneralOverviewDisplay;
import io.mateu.uidl.data.GridTrack;
import io.mateu.uidl.data.Option;
import io.mateu.uidl.data.ResponsiveGrid;
import io.mateu.uidl.data.Slotted;
import io.mateu.uidl.fluent.AutoSaveTrigger;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.fluent.Trigger;
import io.mateu.uidl.fluent.TriggersSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.LabelSupplier;
import io.mateu.uidl.interfaces.OptionsSupplier;
import java.util.List;
import java.util.concurrent.Callable;

/**
 * Record overview page (the Oracle Redwood "General Overview" template): a <b>context switcher</b>
 * at the top jumps between records without leaving the page, and the selected record renders below
 * — typically an {@code EntityHeader} (title, badges, facts strip, highlighted metric) over
 * property-list cards.
 *
 * <p>Extend it, implement {@link #options} (the switcher's entries), {@link #load} and {@link
 * #overview}, and route the class with {@code @UI}/{@code @Route}. The first option is selected by
 * default; picking another re-renders the overview in place.
 */
public abstract class GeneralOverview<Row>
    implements io.mateu.core.domain.RequestBound,
        TriggersSupplier,
        OptionsSupplier,
        LabelSupplier,
        io.mateu.uidl.interfaces.VisibilitySupplier {

  @Label("")
  public String record;

  @Colspan(2)
  @Label("")
  public Callable<Component> _overview = this::build;

  // ── Developer API ─────────────────────────────────────────────────────────

  /** The context switcher's entries (value = record id, label = what the user reads). */
  protected abstract List<Option> switcherOptions(HttpRequest httpRequest);

  /** Loads the record behind a switcher value. Null hides the overview. */
  protected abstract Row load(String id, HttpRequest httpRequest);

  /**
   * The record's overview — typically an {@code EntityHeader} with the title/badges/facts strip
   * over property cards ({@code Card} + {@code PropertyRow}s, {@code StatusList}, …).
   */
  protected abstract Component overview(Row row, HttpRequest httpRequest);

  /**
   * The contextual {@code info} panel (the Redwood general-overview {@code info} slot): secondary,
   * read-only context about the record — related contacts, recent activity, notes — drawn beside
   * the overview on wide pages and stacked with it on narrow ones (above it when {@link
   * GeneralOverviewDisplay#promoteInfoSlot()} is on). Null (the default) = no info panel.
   */
  @Experimental("general overview info panel (since 3.0)")
  protected Component info(Row row, HttpRequest httpRequest) {
    return null;
  }

  /** The info panel's width on wide pages (a CSS length). */
  @Experimental("general overview info panel (since 3.0)")
  protected String infoWidth() {
    return "20rem";
  }

  /** This page's built-in affordances (see {@link GeneralOverviewDisplay}). */
  @Experimental("archetype display options (since 3.0)")
  protected GeneralOverviewDisplay display() {
    return GeneralOverviewDisplay.defaults();
  }

  /**
   * The context switcher's label ("Requisition", "Customer"…). Blank (the default) = no label: the
   * switcher's options say what they are.
   */
  @Experimental("record switcher label (since 3.0)")
  protected String recordLabel() {
    return "";
  }

  /**
   * Labels the switcher with {@link #recordLabel()}: the {@code record} field lives here, where a
   * subclass cannot annotate it. A subclass that supplies labels of its own overrides this.
   */
  @Experimental("record switcher label (since 3.0)")
  @Override
  public String label(String memberName, HttpRequest httpRequest) {
    return "record".equals(memberName) ? recordLabel() : null;
  }

  /** What to show when no record is selected/found. */
  protected Component emptyOverview() {
    return EmptyState.builder()
        .icon("🗂")
        .title(
            io.mateu.core.infra.declarative.BuiltInTexts.translate(
                "Select a record", currentRequest))
        .description(
            io.mateu.core.infra.declarative.BuiltInTexts.translate(
                "Pick a record in the switcher above.", currentRequest))
        .build();
  }

  // ── Wiring ────────────────────────────────────────────────────────────────

  // the request of the call being served: wiring, not state — transient keeps it off the wire
  private transient HttpRequest currentRequest;

  /** The request being served, handed over before the tree is built (see {@code RequestBound}). */
  @Internal
  @Override
  public void bindRequest(HttpRequest httpRequest) {
    currentRequest = httpRequest;
    // the URL is the selection: a reload, a shared link or Back/forward load ?record=<id>
    if (io.mateu.core.infra.declarative.orchestrators.SelectionInUrl.isLoad(httpRequest)) {
      var fromUrl =
          io.mateu.core.infra.declarative.orchestrators.SelectionInUrl.fromUrl(
              httpRequest, URL_PARAMETER);
      if (fromUrl != null) {
        record = fromUrl;
      }
    }
  }

  /**
   * The query parameter of the page's URL that carries the selected record ({@code
   * /requisitions?record=r2}): switching writes it (a history entry per switch), loading the page
   * reads it. Without it the first option is shown, as before.
   */
  public static final String URL_PARAMETER = "record";

  @Override
  public boolean supports(Class<?> fieldType, String fieldName, Class<?> formType) {
    return "record".equals(fieldName);
  }

  @Override
  public List<Option> options(String fieldName, HttpRequest httpRequest) {
    currentRequest = httpRequest;
    return switcherOptions(httpRequest);
  }

  private Component build() {
    offersRecordsToTheTrail(currentRequest);
    var id = record;
    if (id == null || id.isBlank()) {
      var options = switcherOptions(currentRequest);
      if (!options.isEmpty()) {
        id = record = String.valueOf(options.get(0).value());
      }
    }
    var row = id == null || id.isBlank() ? null : load(id, currentRequest);
    if (row == null) {
      return emptyOverview();
    }
    var main = overview(row, currentRequest);
    var display = display();
    var info = display.info().shown() ? info(row, currentRequest) : null;
    if (info == null) {
      return main;
    }
    // main + info on the one responsive grid: side by side on wide pages, stacked below 48rem. The
    // stacked order is the DOM order, which is what promoteInfoSlot flips (info first = on top).
    var promote = display.promoteInfoSlot().enabled();
    var slots =
        promote
            ? List.<Component>of(new Slotted("info", info), new Slotted("main", main))
            : List.<Component>of(new Slotted("main", main), new Slotted("info", info));
    return new ResponsiveGrid(
        "general-overview",
        List.of(GridTrack.fill(), GridTrack.fixed(infoWidth())),
        null,
        slots,
        null,
        "48rem",
        "\"main info\"",
        null,
        null);
  }

  /**
   * A level of a trail (navigation in depth §7): when the page is a record level of a route chain
   * with a trail, its switcher's records become the trail's — the breadcrumb's switcher (every
   * renderer draws it) — and its own context switcher is not drawn. A page with no trail keeps it.
   * Override to hide other fields too (call {@code super} for {@code record}).
   */
  @Override
  public boolean isHidden(String memberName, HttpRequest httpRequest) {
    return "record".equals(memberName) && offersRecordsToTheTrail(httpRequest);
  }

  /** Whether the page is a level of a trail; when it is, its records go to the trail's level. */
  private boolean offersRecordsToTheTrail(HttpRequest httpRequest) {
    if (httpRequest == null) {
      return false;
    }
    var already =
        httpRequest.getAttribute(io.mateu.core.application.runaction.RouteTrail.SIBLINGS_ATTRIBUTE);
    if (already != null) {
      return true;
    }
    var rq = httpRequest.runActionRq();
    var route = rq == null ? null : rq.route();
    System.err.println(
        "DBG offers route="
            + route
            + " req="
            + httpRequest.getClass()
            + " trail="
            + (route == null
                ? null
                : io.mateu.core.application.runaction.RouteTrail.of(route, httpRequest)));
    if (route == null
        || io.mateu.core.application.runaction.RouteTrail.of(route, httpRequest).isEmpty()) {
      return false;
    }
    var options = switcherOptions(httpRequest);
    if (options == null || options.isEmpty()) {
      return false;
    }
    httpRequest.setAttribute(
        io.mateu.core.application.runaction.RouteTrail.SIBLINGS_ATTRIBUTE,
        new io.mateu.core.application.runaction.RouteTrail.LevelSiblings(URL_PARAMETER, options));
    return true;
  }

  @io.mateu.uidl.annotations.Action
  public Object switchRecord(HttpRequest httpRequest) {
    currentRequest = httpRequest;
    if (record != null && !record.isBlank()) {
      io.mateu.core.infra.declarative.orchestrators.SelectionInUrl.pushWith(
          httpRequest, URL_PARAMETER, record);
    }
    return this;
  }

  @Override
  public List<Trigger> triggers(HttpRequest httpRequest) {
    currentRequest = httpRequest;
    // changing the switcher re-renders the overview in place (class annotations are not
    // inherited, so the auto-save trigger is declared here instead of @AutoSave)
    return List.of(new AutoSaveTrigger("switchRecord", 0));
  }
}
