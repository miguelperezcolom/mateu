package io.mateu.core.domain.out.fragmentmapper.mappers;

import io.mateu.core.domain.FieldAccess;
import io.mateu.core.domain.load.LoadRules;
import io.mateu.dtos.ClientSideComponentDto;
import io.mateu.dtos.ComponentDto;
import io.mateu.dtos.DivDto;
import io.mateu.dtos.LoadDto;
import io.mateu.uidl.data.GridColumn;
import io.mateu.uidl.data.GridContent;
import io.mateu.uidl.data.GridGroupColumn;
import io.mateu.uidl.data.Load;
import io.mateu.uidl.data.LoadedPart;
import io.mateu.uidl.data.RestDataSource;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import lombok.extern.slf4j.Slf4j;

/**
 * What loads after the page, on the wire. The mapping remembers, on the request, which {@link Load}
 * each {@link LoadDto} came from: the dto is what the caller is shown (no headers, no secret), and
 * the server calls the source its author wrote.
 */
@Slf4j
public final class Loads {

  private static final String DRAWN = "_mateuDrawnLoads";

  public static final String NEEDS_AN_ID = "A part that loads later needs an id.";

  private static final Set<String> WARNED = ConcurrentHashMap.newKeySet();

  private Loads() {}

  /** The source with its catalogue entry applied; null when there is none. */
  public static RestDataSource resolved(RestDataSource source) {
    if (source == null || !source.hasRef()) {
      return source;
    }
    return RestSourceCatalogMapper.catalogue()
        .get(source.ref())
        .map(source::resolvedAgainst)
        .orElse(source);
  }

  /** What is wrong with {@code load}, its source resolved; null when nothing is. */
  public static String problemOf(Load load, boolean column, String partId) {
    return LoadRules.problemOf(load, column, partId, resolved(LoadRules.sourceOf(load)));
  }

  /**
   * What is wrong with a proxied column whose rows the browser fetched itself: nobody vouches for
   * the row, so its source may not answer with the server's own secret.
   */
  public static String problemOfRows(Load load, boolean serversRows) {
    var source = resolved(LoadRules.sourceOf(load));
    return serversRows || source == null || !source.proxy() || !LoadRules.readsSecret(source)
        ? null
        : "A column's source with a ${secret.<name>} needs rows the server reads: make rowsSource"
            + " proxied too.";
  }

  /** Whether the server makes the call. */
  public static boolean proxied(Load load) {
    var source = load == null ? null : resolved(LoadRules.sourceOf(load));
    return source != null && source.proxy();
  }

  static LoadDto toDto(Load load, boolean column, String id, HttpRequest httpRequest) {
    if (load == null) {
      return null;
    }
    var source = resolved(LoadRules.sourceOf(load));
    var problem =
        !column && blankToNull(id) == null
            ? NEEDS_AN_ID
            : LoadRules.problemOf(load, column, id, source);
    if (problem != null && WARNED.add(id + "|" + problem)) {
      log.warn("invalid_load: '{}': {}", id, problem);
    }
    var batch = load.batch();
    var dto =
        new LoadDto(
            FieldMapper.mapRestDataSource(forTheClient(load.source(), source)),
            blankToNull(load.action()),
            load.resultPath(),
            load.into(),
            load.on(),
            load.placeholder(),
            load.placeholderCount(),
            load.reloadAfter() == null || load.reloadAfter().isEmpty() ? null : load.reloadAfter(),
            batch == null
                ? null
                : new LoadDto.LoadBatchDto(
                    FieldMapper.mapRestDataSource(
                        forTheClient(batch.source(), resolved(batch.source()))),
                    batch.key(),
                    batch.rowKey(),
                    batch.itemsPath(),
                    batch.valuePath()),
            problem == null && source != null && source.proxy()
                ? LoadRules.wireReads(load, source)
                : null);
    remember(dto, load, httpRequest);
    return dto;
  }

  /**
   * What the author wrote on the surface, and that the server makes the call when its catalogue
   * entry says so: the browser may not hold the entry, and a call it made itself would be another.
   */
  private static RestDataSource forTheClient(RestDataSource written, RestDataSource resolved) {
    if (written == null || resolved == null || written.proxy() || !resolved.proxy()) {
      return written;
    }
    return new RestDataSource(
        written.ref(),
        written.url(),
        written.method(),
        null,
        null,
        written.itemsPath(),
        written.valuePath(),
        written.labelPath(),
        true,
        written.sample());
  }

  /** A column of a form's grid field, which does not load after the page: it shows blank. */
  static GridContent notInAGridField(GridContent content, String fieldId) {
    if (content instanceof GridGroupColumn group && group.columns() != null) {
      return new GridGroupColumn(
          group.id(),
          group.label(),
          group.style(),
          group.cssClasses(),
          group.columns().stream()
              .map(column -> (GridColumn) notInAGridField(column, fieldId))
              .toList());
    }
    if (!(content instanceof GridColumn column) || column.load() == null) {
      return content;
    }
    warnOfAGridField(fieldId, column.id());
    return column.toBuilder().load(null).build();
  }

  public static void warnOfAGridField(String fieldId, String columnId) {
    if (WARNED.add(fieldId + "." + columnId + "|grid field")) {
      log.warn(
          "load_not_drawn: '{}.{}': This column's load is not drawn inside a form's grid field: it"
              + " shows blank.",
          fieldId,
          columnId);
    }
  }

  /** {@code mapped} with how it loads after the page; itself when {@code load} is null. */
  public static ComponentDto part(Load load, ComponentDto mapped, HttpRequest httpRequest) {
    return part(new LoadedPart(null, null, load), mapped, httpRequest);
  }

  /** A component that loads after the page: {@code mapped}, its content, with its load. */
  public static ComponentDto part(LoadedPart part, ComponentDto mapped, HttpRequest httpRequest) {
    if (mapped == null || part.load() == null) {
      return mapped;
    }
    if (mapped instanceof ClientSideComponentDto client) {
      var id =
          blankToNull(part.id()) != null
              ? part.id()
              : part.content() == null ? blankToNull(client.id()) : authoredIdOf(part.content());
      return client.withId(id).withLoad(toDto(part.load(), false, id, httpRequest));
    }
    // an island has a state of its own: what loads is the place it is in
    var id = blankToNull(part.id());
    return new ClientSideComponentDto(new DivDto(""), id, List.of(mapped), "", "", null)
        .withLoad(toDto(part.load(), false, id, httpRequest));
  }

  /**
   * The id its author gave {@code content}; null when there is none. Never the one a mapper makes
   * up for it: the page is drawn again to find the part, with others.
   */
  private static String authoredIdOf(Component content) {
    try {
      return content.getClass().getMethod("id").invoke(content) instanceof String id
          ? blankToNull(id)
          : null;
    } catch (ReflectiveOperationException none) {
      return null;
    }
  }

  /**
   * Whether the caller may read what the cells of a column are asked with: every {@code row.} read
   * of its source, by its whole path in {@code rowType}. A column that reads another is not drawn.
   */
  public static boolean mayReadRow(Class<?> rowType, Load load, HttpRequest httpRequest) {
    var source = resolved(LoadRules.sourceOf(load));
    if (source == null || rowType == null) {
      return true;
    }
    var reads = new java.util.ArrayList<>(LoadRules.readsOf(source).refs());
    if (load.batch() != null && load.source() == null && load.batch().key() != null) {
      reads.add("row." + LoadRules.rowKeyOf(load.batch()));
    }
    return reads.stream()
        .filter(ref -> ref.startsWith("row."))
        .allMatch(ref -> mayRead(rowType, ref.substring(4), httpRequest));
  }

  private static boolean mayRead(Class<?> type, String path, HttpRequest httpRequest) {
    var at = type;
    for (var segment : path.split("\\.")) {
      if (at == null || at.isInterface() || !FieldAccess.isApplicationType(at)) {
        return true; // a map, a list or a plain value: no declaration to ask
      }
      java.lang.reflect.Field field = null;
      for (var one : io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields(at)) {
        if (one.getName().equals(segment)) {
          field = one;
        }
      }
      if (field == null) {
        return true; // no such value: the cell is asked with none
      }
      if (!FieldAccess.mayRead(at, field, httpRequest)) {
        return false;
      }
      at = field.getType();
    }
    return true;
  }

  // ── what this request drew ────────────────────────────────────────────────────────────────

  @SuppressWarnings("unchecked")
  private static Map<LoadDto, Load> drawn(HttpRequest httpRequest) {
    if (httpRequest == null) {
      return new IdentityHashMap<>();
    }
    if (httpRequest.getAttribute(DRAWN) instanceof Map<?, ?> map) {
      return (Map<LoadDto, Load>) map;
    }
    var map = java.util.Collections.synchronizedMap(new IdentityHashMap<LoadDto, Load>());
    httpRequest.setAttribute(DRAWN, map);
    return map;
  }

  private static void remember(LoadDto dto, Load load, HttpRequest httpRequest) {
    drawn(httpRequest).put(dto, load);
  }

  /** Whether this request drew something that loads after the page. */
  public static boolean drewAny(HttpRequest httpRequest) {
    return httpRequest != null
        && httpRequest.getAttribute(DRAWN) instanceof Map<?, ?> map
        && !map.isEmpty();
  }

  /** The load, as its author wrote it, behind one this request drew; null when it drew none. */
  public static Load behind(LoadDto dto, HttpRequest httpRequest) {
    return dto == null ? null : drawn(httpRequest).get(dto);
  }

  private static String blankToNull(String text) {
    return text == null || text.isBlank() ? null : text;
  }
}
