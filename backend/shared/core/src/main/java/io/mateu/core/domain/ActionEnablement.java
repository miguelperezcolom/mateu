package io.mateu.core.domain;

import io.mateu.core.infra.declarative.BuiltInTexts;
import io.mateu.core.infra.declarative.orchestrators.collectiondetail.CollectionDetail;
import io.mateu.uidl.UserFacingException;
import io.mateu.uidl.annotations.ActionSelection;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import lombok.extern.slf4j.Slf4j;

/**
 * Hierarchical actions (design/backoffice-components.md §B): an action's {@code enabledWhen}, as
 * the SERVER sees it.
 *
 * <ul>
 *   <li>{@link #compile}: the {@code selection} sugar of {@code @Toolbar}/{@code @Button}/{@code
 *       ListToolbarButton} turned into the {@code enabledWhen} (and default reason) the wire
 *       carries;
 *   <li>{@link #check}: the re-check before an action runs (D-B2, on top of strict action mode) —
 *       falsy refuses the call with the button's reason; never trusts the client's say-so.
 * </ul>
 *
 * <p>The scope is {@code state} (the component state), {@code appState}, {@code selection} and
 * {@code selectionCount}. An expression naming a client-only root ({@code data}, {@code appData})
 * or outside the {@link ProxyExpression} subset is not checked: the server cannot evaluate it as
 * the browser does, and refusing on a guess would break a working screen. The .NET and Python ports
 * apply the same rule, with the same texts.
 */
@Slf4j
public final class ActionEnablement {

  private ActionEnablement() {}

  /** The refusal when the button gives no reason. */
  public static final String NOT_AVAILABLE = "This action is not available.";

  /** The refusal when the page says the button is enabled and the stored record no longer does. */
  public static final String NO_LONGER =
      "This is no longer possible. Reload the page and try again.";

  /** The state as the browser sent it, on a request whose selected rows are the stored ones. */
  public static final String POSTED = "mateu.enablement.posted";

  private static final String SELECTED_SUFFIX = "_selected_items";

  private static final Pattern CLIENT_ONLY =
      Pattern.compile("(?<![.\\w$])(data|appData)(?![\\w$])");

  private static final Pattern PLACEHOLDER = Pattern.compile("\\$\\{([^}]*)}");

  /** A button's enablement once its {@code selection} sugar is compiled. */
  public record Compiled(String enabledWhen, String disabledReason, boolean rowsSelectedRequired) {}

  /**
   * {@code selection} folded into {@code enabledWhen}: NONE {@code selectionCount == 0}, ONE {@code
   * selectionCount == 1}, MANY {@code selectionCount >= 1} (and rows required), ANDed before a
   * declared expression. The default reason applies only when neither a reason nor an expression
   * was declared (with an expression, the rule failing may be the declared one).
   */
  public static Compiled compile(
      ActionSelection selection, String enabledWhen, String disabledReason, HttpRequest rq) {
    var declared = blankToNull(enabledWhen);
    var reason = blankToNull(disabledReason);
    if (selection == null || selection == ActionSelection.ANY) {
      return new Compiled(declared, reason, false);
    }
    String rule;
    String defaultReason;
    switch (selection) {
      case NONE -> {
        rule = "selectionCount == 0";
        defaultReason = "Clear the selection first";
      }
      case ONE -> {
        rule = "selectionCount == 1";
        defaultReason = "Select one row";
      }
      default -> {
        rule = "selectionCount >= 1";
        defaultReason = "Select at least one row";
      }
    }
    var expression = declared == null ? rule : "(" + rule + ") && (" + declared + ")";
    if (reason == null && declared == null) {
      reason = BuiltInTexts.translate(defaultReason, rq);
    }
    return new Compiled(expression, reason, selection == ActionSelection.MANY);
  }

  /**
   * {@link #compile(ActionSelection, String, String, HttpRequest)} for the button {@code element}
   * declares. On a {@link CollectionDetail} page the selection is the OPEN ITEM — it has no checked
   * rows, so {@code selectionCount} would always be 0 —: ONE and MANY need an item open, NONE none.
   */
  public static Compiled compile(
      java.lang.reflect.AnnotatedElement element,
      ActionSelection selection,
      String enabledWhen,
      String disabledReason,
      HttpRequest rq) {
    var picksAnItem =
        element instanceof java.lang.reflect.Member member
            && CollectionDetail.class.isAssignableFrom(member.getDeclaringClass());
    if (!picksAnItem || selection == null || selection == ActionSelection.ANY) {
      return compile(selection, enabledWhen, disabledReason, rq);
    }
    var none = selection == ActionSelection.NONE;
    var rule = none ? "!state._selectedId" : "!!state._selectedId";
    var declared = blankToNull(enabledWhen);
    var reason = blankToNull(disabledReason);
    if (reason == null && declared == null) {
      reason = BuiltInTexts.translate(none ? "Clear the selection first" : "Select an item", rq);
    }
    return new Compiled(
        declared == null ? rule : "(" + rule + ") && (" + declared + ")", reason, false);
  }

  /**
   * The selected rows the server sees: {@code crud_selected_items} when it is a list, else the
   * first {@code *_selected_items} list by sorted key, else none — the clients' rule with no
   * listing id (conformance/client/action-enablement.json {@code selectionOf}).
   */
  public static List<?> selectionOf(Map<String, Object> state, String listingId) {
    if (state != null
        && listingId != null
        && state.get(listingId + SELECTED_SUFFIX) instanceof List<?> own) {
      return own;
    }
    return selectionOf(state);
  }

  public static List<?> selectionOf(Map<String, Object> state) {
    if (state == null) {
      return List.of();
    }
    if (state.get("crud" + SELECTED_SUFFIX) instanceof List<?> crud) {
      return crud;
    }
    return state.keySet().stream()
        .filter(k -> k.endsWith(SELECTED_SUFFIX) && state.get(k) instanceof List<?>)
        .sorted()
        .findFirst()
        .map(k -> (List<?>) state.get(k))
        .orElse(List.of());
  }

  /**
   * Refuses the action when {@code enabledWhen} is false for this request: a {@link
   * UserFacingException} with the interpolated {@code disabledReason}, else {@link #NOT_AVAILABLE}.
   * Nothing to check (blank, client-only, outside the subset, failing to evaluate): passes.
   */
  public static void check(String enabledWhen, String disabledReason, HttpRequest rq) {
    check(enabledWhen, disabledReason, rq, null);
  }

  /**
   * {@link #check(String, String, HttpRequest)} for a button acting on ONE listing or grid ({@code
   * listingId}, e.g. a bulk bar's grid): {@code selection} is that grid's selected rows first (the
   * clients' {@code selectionOf(state, listingId)}).
   */
  public static void check(
      String enabledWhen, String disabledReason, HttpRequest rq, String listingId) {
    if (enabledWhen == null || enabledWhen.isBlank() || rq == null) {
      return;
    }
    if (CLIENT_ONLY.matcher(enabledWhen).find()) {
      return;
    }
    var rqDto = rq.runActionRq();
    // as the page has checked it: a read-only status is not the request's to say
    Map<String, Object> state =
        io.mateu.core.domain.out.componentmapper.ScopeSeals.checked(
            rqDto != null ? rqDto.componentState() : Map.of(), rq);
    Map<String, Object> appState = rqDto != null ? rqDto.appState() : Map.of();
    var roots = rootsOf(state, appState, listingId);
    Object value;
    try {
      value = ProxyExpression.evaluate(enabledWhen, state, Map.of(), key -> null, roots);
    } catch (ProxyExpression.Unsupported e) {
      log.debug("enabledWhen '{}' not checked on the server: {}", enabledWhen, e.getMessage());
      return; // outside the subset: only the client decides
    } catch (RuntimeException e) {
      // nobody can say it is enabled: a member of a missing value…
      log.warn(
          "refused: '{}' of {} is enabled when \"{}\", which cannot be evaluated over what the page"
              + " holds ({}). Write it so that it can be when a value is missing"
              + " (state.name?.length > 0)",
          rqDto == null ? null : rqDto.actionId(),
          rqDto == null ? null : rqDto.serverSideType(),
          enabledWhen,
          e.toString());
      value = false;
    }
    var there = io.mateu.core.domain.out.componentmapper.ScopeSeals.recordIsThere(rq);
    boolean gone = Boolean.FALSE.equals(there);
    if (ProxyExpression.truthy(value) && !gone) {
      return;
    }
    if (gone
        || ((there != null || rq.getAttribute(POSTED) != null)
            && wasEnabled(enabledWhen, appState, listingId, rq))) {
      throw new UserFacingException(BuiltInTexts.translate(NO_LONGER, rq));
    }
    var reason =
        interpolate(
            blankToNull(disabledReason),
            io.mateu.core.infra.security.PageScope.seen(state, rq),
            roots);
    throw new UserFacingException(
        reason != null ? reason : BuiltInTexts.translate(NOT_AVAILABLE, rq));
  }

  /** The refusal of an action nobody can say is enabled. */
  public static UserFacingException notAvailable(HttpRequest rq) {
    return new UserFacingException(BuiltInTexts.translate(NOT_AVAILABLE, rq));
  }

  /** Whether the request itself says that the button is enabled: the page is behind the store. */
  @SuppressWarnings("unchecked")
  private static boolean wasEnabled(
      String enabledWhen, Map<String, Object> appState, String listingId, HttpRequest rq) {
    var sent =
        rq.getAttribute(POSTED) instanceof Map<?, ?> posted
            ? (Map<String, Object>) posted
            : rq.runActionRq().componentState();
    Map<String, Object> state = sent == null ? Map.of() : sent;
    try {
      return ProxyExpression.truthy(
          ProxyExpression.evaluate(
              enabledWhen, state, Map.of(), key -> null, rootsOf(state, appState, listingId)));
    } catch (RuntimeException e) {
      return false; // what the browser could not evaluate it did not enable
    }
  }

  private static Map<String, Object> rootsOf(
      Map<String, Object> state, Map<String, Object> appState, String listingId) {
    var selection = selectionOf(state, listingId);
    var roots = new HashMap<String, Object>();
    roots.put("appState", appState != null ? appState : Map.of());
    roots.put("selection", selection);
    roots.put("selectionCount", (double) selection.size());
    return roots;
  }

  /** {@code ${…}} of a reason, over the same scope; a failing placeholder renders empty. */
  static String interpolate(String template, Map<String, Object> state, Map<String, Object> roots) {
    if (template == null || !template.contains("${")) {
      return template;
    }
    Matcher m = PLACEHOLDER.matcher(template);
    var out = new StringBuilder();
    while (m.find()) {
      String text;
      try {
        var v = ProxyExpression.evaluate(m.group(1).trim(), state, Map.of(), key -> null, roots);
        text = v == null || v == ProxyExpression.UNDEFINED ? "" : ProxyExpression.text(v);
      } catch (RuntimeException e) {
        text = "";
      }
      m.appendReplacement(out, Matcher.quoteReplacement(text));
    }
    m.appendTail(out);
    var result = out.toString();
    return result.isBlank() ? null : result;
  }

  /**
   * What the annotations on an action method declare, merged: the placement ({@code
   * ListToolbarButton}, {@code ViewToolbarButton}) first, then {@code @Toolbar}, then {@code
   * Button} — each attribute from the first that sets it. Rendering and the server re-check read
   * this one answer, so they cannot disagree.
   */
  public record Declared(
      String section,
      ActionSelection selection,
      String enabledWhen,
      String visibleWhen,
      String disabledReason,
      String confirm) {

    /** Nothing declared. */
    public boolean isNone() {
      return section == null
          && (selection == null || selection == ActionSelection.ANY)
          && enabledWhen == null
          && visibleWhen == null
          && disabledReason == null
          && confirm == null;
    }
  }

  public static Declared declared(java.lang.reflect.AnnotatedElement element) {
    String section = null;
    ActionSelection selection = ActionSelection.ANY;
    String enabledWhen = null;
    String visibleWhen = null;
    String reason = null;
    String confirm = null;
    var sources = new java.util.ArrayList<Object[]>();
    var list =
        io.mateu.core.infra.reflection.MetaAnnotations.find(
            element, io.mateu.uidl.annotations.ListToolbarButton.class);
    if (list != null) {
      sources.add(
          new Object[] {
            list.section(),
            list.selection(),
            list.enabledWhen(),
            list.visibleWhen(),
            list.disabledReason(),
            list.confirm()
          });
    }
    var view =
        io.mateu.core.infra.reflection.MetaAnnotations.find(
            element, io.mateu.uidl.annotations.ViewToolbarButton.class);
    if (view != null) {
      sources.add(
          new Object[] {
            view.section(),
            view.selection(),
            view.enabledWhen(),
            view.visibleWhen(),
            view.disabledReason(),
            view.confirm()
          });
    }
    var toolbar =
        io.mateu.core.infra.reflection.MetaAnnotations.find(
            element, io.mateu.uidl.annotations.Toolbar.class);
    if (toolbar != null) {
      sources.add(
          new Object[] {
            toolbar.section(),
            toolbar.selection(),
            toolbar.enabledWhen(),
            toolbar.visibleWhen(),
            toolbar.disabledReason(),
            toolbar.confirm()
          });
    }
    var button =
        io.mateu.core.infra.reflection.MetaAnnotations.find(
            element, io.mateu.uidl.annotations.Button.class);
    if (button != null) {
      sources.add(
          new Object[] {
            button.section(),
            button.selection(),
            button.enabledWhen(),
            button.visibleWhen(),
            button.disabledReason(),
            button.confirm()
          });
    }
    for (var src : sources) {
      if (section == null) section = blankToNull((String) src[0]);
      if (selection == ActionSelection.ANY && src[1] != null) selection = (ActionSelection) src[1];
      if (enabledWhen == null) enabledWhen = blankToNull((String) src[2]);
      if (visibleWhen == null) visibleWhen = blankToNull((String) src[3]);
      if (reason == null) reason = blankToNull((String) src[4]);
      if (confirm == null) confirm = blankToNull((String) src[5]);
    }
    return new Declared(section, selection, enabledWhen, visibleWhen, reason, confirm);
  }

  /**
   * {@code button} with what {@code element}'s annotations declare: section, compiled {@code
   * enabledWhen} and reason, {@code visibleWhen}, {@code confirm} (translated), and the selection
   * guard OR-ed in.
   */
  public static io.mateu.uidl.data.Button decorate(
      io.mateu.uidl.data.Button button,
      java.lang.reflect.AnnotatedElement element,
      HttpRequest rq) {
    var d = declared(element);
    if (d.isNone()) {
      return button;
    }
    var compiled = compile(element, d.selection(), d.enabledWhen(), d.disabledReason(), rq);
    return button.toBuilder()
        .section(d.section())
        .enabledWhen(compiled.enabledWhen())
        .visibleWhen(d.visibleWhen())
        .disabledReason(
            compiled.disabledReason() == null
                ? null
                : BuiltInTexts.translate(compiled.disabledReason(), rq))
        .confirm(d.confirm() == null ? null : BuiltInTexts.translate(d.confirm(), rq))
        .rowsSelectedRequired(button.rowsSelectedRequired() || compiled.rowsSelectedRequired())
        .build();
  }

  /** The server re-check of what {@code element}'s annotations declare. */
  public static void checkDeclared(java.lang.reflect.AnnotatedElement element, HttpRequest rq) {
    var d = declared(element);
    if (d.isNone()) {
      return;
    }
    var compiled = compile(element, d.selection(), d.enabledWhen(), d.disabledReason(), rq);
    check(compiled.enabledWhen(), compiled.disabledReason(), rq, bulkBarGridOf(element, rq));
  }

  /**
   * The grid a bulk-bar button ({@code @Button(forGrid)}) acts on, as its state key reads (under
   * the nested form it lives in); null for any other button.
   */
  private static String bulkBarGridOf(java.lang.reflect.AnnotatedElement element, HttpRequest rq) {
    var button =
        io.mateu.core.infra.reflection.MetaAnnotations.find(
            element, io.mateu.uidl.annotations.Button.class);
    if (button == null || button.forGrid().isBlank()) {
      return null;
    }
    var path =
        rq != null && rq.getAttribute(HttpRequest.NESTED_FORM_PATH) instanceof String p ? p : "";
    return path + button.forGrid().trim();
  }

  private static String blankToNull(String value) {
    return value == null || value.isBlank() ? null : value;
  }
}
