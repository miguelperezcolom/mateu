package io.mateu.core.application.runaction;

import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.domain.load.LoadPaths;
import io.mateu.core.domain.load.LoadRules;
import io.mateu.core.domain.out.UiIncrementMapperProvider;
import io.mateu.core.domain.out.fragmentmapper.mappers.Loads;
import io.mateu.core.infra.declarative.orchestrators.crud.Crud;
import io.mateu.core.infra.security.PageScope;
import io.mateu.core.infra.uploads.UploadTickets;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.UserFacingException;
import io.mateu.uidl.data.Load;
import io.mateu.uidl.data.RestDataSource;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * {@code __restfetch__} for what loads after the page: a part ({@code part}), a listing's cell
 * ({@code cell}) or one of its pages of cells ({@code cellBatch}).
 *
 * <p>Whoever asks is judged now: the page is drawn again for them, and a part or a column it does
 * not have is refused. A cell is asked with the row its seal says, and only the value the author
 * chose is answered, never the rest of what the service said.
 */
final class LoadCalls {

  static final Set<String> KINDS = Set.of("part", "cell", "cellBatch");

  static final String STALE = "This page is out of date. Reload it.";
  static final String REFUSED = "Not available.";

  /** Below the 30 s the browser waits. */
  private static final Duration TIMEOUT = Duration.ofSeconds(25);

  /** What a call says of its row: never a value to call the source with. */
  private static final Set<String> NOT_STATE = Set.of("_row", "_rows", "_seal", "_seals", "row");

  private static final Pattern EXPRESSION = Pattern.compile("\\$\\{([^}]*)}");
  private static final Pattern IDS = Pattern.compile("\\$\\{\\s*ids\\s*}");

  private final RestProxyCalls proxy;
  private final UiIncrementMapperProvider mappers;

  /** The crud's form this request is of; one of these is made for each request. */
  private CrudForms.Form form;

  LoadCalls(RestProxyCalls proxy, UiIncrementMapperProvider mappers) {
    this.proxy = proxy;
    this.mappers = mappers;
  }

  static boolean isLoad(RunActionCommand command) {
    return KINDS.contains(
        String.valueOf(RestProxyCalls.parametersOf(command).getOrDefault("_sourceKind", "")));
  }

  static UIIncrementDto refused() {
    return RestProxyCalls.loadError(403, "refused", REFUSED);
  }

  static UIIncrementDto stale() {
    return RestProxyCalls.loadError(409, "stale", STALE);
  }

  private static UIIncrementDto invalid(String message) {
    return RestProxyCalls.loadError(400, "invalid", message);
  }

  UIIncrementDto fetch(Object instance, RunActionCommand command) {
    var params = RestProxyCalls.parametersOf(command);
    var id = String.valueOf(params.getOrDefault("_sourceId", ""));
    try {
      form =
          instance instanceof Crud<?, ?, ?, ?, ?, ?>
              ? null // the list's own; one of its forms, only when the part is not in the list
              : CrudForms.of(instance, command); // refused here when it is not the caller's
      if (form != null) {
        form.fix(command.httpRequest());
      }
      var drawn = DrawnLoads.of(instance, command, mappers).block(); // off the request's own thread
      return switch (String.valueOf(params.get("_sourceKind"))) {
        case "part" -> part(partOf(drawn, instance, id, command), instance, command, params);
        case "cell" -> cell(drawn.column(id), instance, command, params);
        default -> batch(drawn.column(id), instance, command, params);
      };
    } catch (RestProxyCalls.RestProxyException e) {
      return RestProxyCalls.loadFailure(e);
    } catch (MateuForbiddenException e) {
      return refused();
    } catch (UserFacingException e) {
      if (PageScope.RELOAD.equals(e.getMessage())) {
        return stale();
      }
      throw e;
    }
  }

  /** The part as whoever has it draws it: the page, or the form its page or its list opens. */
  private DrawnLoads.Part partOf(
      DrawnLoads drawn, Object instance, String id, RunActionCommand command) {
    if (form != null && !form.isView()) {
      return form.part(id, command);
    }
    var part = drawn.part(id);
    if (part != null || form != null) {
      return part;
    }
    if (!(instance instanceof Crud<?, ?, ?, ?, ?, ?>)) {
      return SavedForm.partOf(instance, id, command, mappers);
    }
    form = CrudForms.of(instance, command);
    if (form == null || form.isView()) {
      // a record open to be read is drawn in its own class, and that is what the client names
      return null;
    }
    form.fix(command.httpRequest());
    return form.part(id, command);
  }

  private UIIncrementDto part(
      DrawnLoads.Part part, Object instance, RunActionCommand command, Map<String, Object> params) {
    if (part == null || (part.load().source() == null && !part.repeated())) {
      return refused();
    }
    var problem = part.problem();
    if (problem != null) {
      return invalid(problem);
    }
    var source = Loads.resolved(part.load().source());
    if (!source.proxy()) {
      return refused(); // the browser's call to make: the server never makes it for it
    }
    var answer = call(source, null, instance, command, params, null);
    return RestProxyCalls.loaded(LoadPaths.pathOf(answer, part.load().resultPath()));
  }

  private UIIncrementDto cell(
      DrawnLoads.Column column,
      Object instance,
      RunActionCommand command,
      Map<String, Object> params) {
    if (column == null || column.load().source() == null) {
      return refused();
    }
    var problem = problemOf(column);
    if (problem != null) {
      return invalid(problem);
    }
    var source = Loads.resolved(column.load().source());
    if (!source.proxy()) {
      return refused();
    }
    var row = params.get("_row");
    if (column.sealed()) {
      row = opened(params.get("_seal"), column, instance, command);
      if (row == null) {
        return stale();
      }
    }
    var answer = call(source, asMap(row), instance, command, params, null);
    var items = LoadPaths.pathOf(answer, source.itemsPath());
    return RestProxyCalls.loaded(LoadPaths.pathOf(items, source.valuePath()));
  }

  private UIIncrementDto batch(
      DrawnLoads.Column column,
      Object instance,
      RunActionCommand command,
      Map<String, Object> params) {
    if (column == null || column.load().batch() == null) {
      return refused();
    }
    var problem = problemOf(column);
    if (problem != null) {
      return invalid(problem);
    }
    var batch = column.load().batch();
    var source = Loads.resolved(batch.source());
    if (!source.proxy()) {
      return refused();
    }
    if (!(params.get("_rows") instanceof List<?> rows)) {
      return invalid("_rows is a list.");
    }
    // as many as a search of this server answers at most, whatever the request says
    if (rows.size() > io.mateu.core.domain.act.ListingQueryGuard.maxSize()) {
      return invalid("More rows than a page of a listing may have.");
    }
    var keys = new ArrayList<Object>();
    for (var row : rows) {
      var values = asMap(row);
      if (column.sealed()) {
        values = opened(values.get("_seal"), column, instance, command);
        if (values == null) {
          return stale(); // one bad seal, and the page's
        }
      }
      keys.add(values.get(LoadRules.rowKeyOf(batch)));
    }
    var ids = LoadRules.batchIds(keys);
    if (ids.isEmpty()) {
      return RestProxyCalls.loaded(new LinkedHashMap<String, Object>());
    }
    var answer = call(source, null, instance, command, params, ids);
    var matched =
        LoadRules.matchBatch(
            answer, itemsPathOf(column.load(), source), batch.key(), batch.valuePath());
    if (matched == null) {
      throw new RestProxyCalls.RestProxyException(0, "The answer is not a list");
    }
    // of what the service answered, the rows asked for and nothing else
    var asked = new java.util.HashSet<String>();
    keys.forEach(key -> asked.add(String.valueOf(LoadPaths.keyText(key))));
    matched.keySet().retainAll(asked);
    return RestProxyCalls.loaded(matched);
  }

  private static String itemsPathOf(Load load, RestDataSource source) {
    var own = load.batch().itemsPath();
    return own == null || own.isBlank() ? source.itemsPath() : own;
  }

  /** The load's own problem, or that its secret would answer for a row nobody vouches for. */
  private static String problemOf(DrawnLoads.Column column) {
    var problem = Loads.problemOf(column.load(), true, column.columnId());
    if (problem != null) {
      return problem;
    }
    return Loads.problemOfRows(column.load(), column.rowsAreTheServers());
  }

  /** The row a seal says, by full path; null when it is not one of this column, for this caller. */
  private static Map<String, Object> opened(
      Object text, DrawnLoads.Column column, Object instance, RunActionCommand command) {
    var seal =
        text instanceof String one ? UploadTickets.openSeal(one, command.httpRequest()) : null;
    if (seal == null
        || !DrawnLoads.rowTypeOf(instance).equals(seal.islandType())
        || !DrawnLoads.originOf(instance, column, command.httpRequest()).equals(seal.origin())) {
      return null;
    }
    return seal.scope();
  }

  /**
   * The call: {@code row} by full path, the state as the page has it, and nothing else. Each {@code
   * ${…}} is replaced by one that names its value alone, so no other thing in the request can be
   * read under its name.
   */
  private Object call(
      RestDataSource source,
      Map<String, Object> row,
      Object instance,
      RunActionCommand command,
      Map<String, Object> params,
      String ids) {
    proxy.requireStepUp(source, command);
    var own = new LinkedHashMap<String, Object>(params);
    own.keySet().removeAll(NOT_STATE);
    var fixed = new LinkedHashMap<String, Object>();
    var state = proxy.stateOf(instance, command, own, fixed);
    if (form != null) {
      var typed = new LinkedHashMap<>(form.typed(command));
      typed.keySet().removeAll(fixed.keySet());
      state.putAll(typed);
    }
    if (SampleSources.enabled() && source.carriesSample()) {
      return source.sample();
    }
    if (ids != null && (".".equals(ids) || "..".equals(ids) || idsInOrigin(source.url()))) {
      throw new RestProxyCalls.RestProxyException(0, "An id cannot choose where a call goes");
    }
    var values = new LinkedHashMap<String, Object>();
    var headers = new LinkedHashMap<String, String>();
    if (source.headers() != null) {
      source
          .headers()
          .forEach((name, value) -> headers.put(name, own(value, row, state, ids, values)));
    }
    var scoped =
        RestDataSource.builder()
            .ref(source.ref())
            .url(own(source.url(), row, state, ids, values))
            .method(source.method())
            .headers(headers)
            .body(own(source.body(), row, state, ids, values))
            .proxy(true)
            .build();
    return proxy.performRestCall(scoped, values, command.httpRequest(), TIMEOUT);
  }

  private static String own(
      String template,
      Map<String, Object> row,
      Map<String, Object> state,
      String ids,
      Map<String, Object> values) {
    if (template == null || !template.contains("${")) {
      return template;
    }
    var matcher = EXPRESSION.matcher(template);
    var out = new StringBuilder();
    while (matcher.find()) {
      var ref = matcher.group(1).trim();
      String replacement;
      if (ref.startsWith("secret.")) {
        replacement = matcher.group();
      } else if ("ids".equals(ref)) {
        replacement = ids == null ? "" : ids; // encoded already, each by itself
      } else {
        Object value = null;
        if (ref.startsWith("row.") && row != null) {
          value = row.get(ref.substring(4));
        } else if (ref.startsWith("state.")) {
          value = LoadPaths.pathOf(state, ref.substring(6));
        }
        var name = "v" + values.size();
        values.put(name, value == LoadPaths.MISSING ? null : value);
        replacement = "${state." + name + "}";
      }
      matcher.appendReplacement(out, java.util.regex.Matcher.quoteReplacement(replacement));
    }
    matcher.appendTail(out);
    return out.toString();
  }

  /** Whether {@code ${ids}} is before the url's first slash: the host is configuration. */
  private static boolean idsInOrigin(String url) {
    var ids = IDS.matcher(url);
    if (!ids.find()) {
      return false;
    }
    var scheme = url.indexOf("://");
    var slash = url.indexOf('/', scheme < 0 ? 0 : scheme + 3);
    return slash < 0 || ids.start() < slash;
  }

  @SuppressWarnings("unchecked")
  private static Map<String, Object> asMap(Object value) {
    return value instanceof Map<?, ?> map ? (Map<String, Object>) map : Map.of();
  }
}
