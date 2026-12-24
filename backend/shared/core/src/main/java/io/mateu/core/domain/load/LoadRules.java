package io.mateu.core.domain.load;

import io.mateu.uidl.data.Load;
import io.mateu.uidl.data.LoadBatch;
import io.mateu.uidl.data.RestDataSource;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * The rules of a {@code load} the server applies too: what its source reads, what is wrong with it,
 * what the seal of a column's cell is bound to, how a batch's answer is matched. The spec is
 * libs/mateu's {@code deferredParts.ts}, pinned by {@code conformance/client/deferred-parts.json}.
 */
public final class LoadRules {

  /** The seal origin of a listing column: {@code _column:} + what it is bound to. */
  public static final String COLUMN_SEAL_ORIGIN = "_column:";

  private static final Pattern EXPRESSION = Pattern.compile("\\$\\{([^}]*)}");
  private static final Pattern SECRET_REF = Pattern.compile("secret\\.[A-Za-z_][A-Za-z0-9_]*");
  private static final Pattern PLAIN_REF =
      Pattern.compile("(row|state)(\\.(?:[A-Za-z_$][A-Za-z0-9_$]*|0|[1-9][0-9]*))+");

  /**
   * What a source's templates read, by full path; {@code exact} only when it has a url and all it
   * reads is a plain {@code row.<path>} or {@code state.<path>}.
   */
  public record Reads(List<String> refs, boolean exact) {}

  private LoadRules() {}

  /** Every template of a source, in the order url, body, headers. */
  private static List<String> templatesOf(RestDataSource source) {
    var templates = new ArrayList<String>();
    templates.add(source.url() == null ? "" : source.url());
    templates.add(source.body() == null ? "" : source.body());
    if (source.headers() != null) {
      source.headers().values().forEach(value -> templates.add(value == null ? "" : value));
    }
    return templates;
  }

  /** Every {@code ${…}} of a source's templates, trimmed, in order. */
  static List<String> refsOf(RestDataSource source) {
    var refs = new ArrayList<String>();
    for (var template : templatesOf(source)) {
      var matcher = EXPRESSION.matcher(template);
      while (matcher.find()) {
        refs.add(matcher.group(1).trim());
      }
    }
    return refs;
  }

  public static Reads readsOf(RestDataSource source) {
    var exact = source.url() != null && !source.url().isEmpty();
    var refs = new LinkedHashSet<String>();
    for (var ref : refsOf(source)) {
      if ("ids".equals(ref) || SECRET_REF.matcher(ref).matches()) {
        continue;
      }
      if (PLAIN_REF.matcher(ref).matches()) {
        refs.add(ref);
      } else {
        exact = false;
      }
    }
    return new Reads(List.copyOf(refs), exact);
  }

  /** Whether the server's own secrets travel in the request. */
  public static boolean readsSecret(RestDataSource source) {
    return refsOf(source).stream().anyMatch(ref -> SECRET_REF.matcher(ref).matches());
  }

  /** The source of a load: the batch's for a column with one. */
  public static RestDataSource sourceOf(Load load) {
    return load.source() != null
        ? load.source()
        : load.batch() == null ? null : load.batch().source();
  }

  /** The state keys a part's answer fills. */
  public static List<String> intoOf(Load load, String partId) {
    return load.into() != null && !load.into().isEmpty()
        ? load.into()
        : partId == null || partId.isBlank() ? List.of() : List.of(partId);
  }

  /** The row's field a batch is matched by. */
  public static String rowKeyOf(LoadBatch batch) {
    return blank(batch.rowKey()) ? batch.key() : batch.rowKey();
  }

  /**
   * The reads the server writes on the wire for a proxied source: a batch's row key, then what the
   * templates read.
   */
  public static List<String> wireReads(Load load, RestDataSource resolved) {
    var reads = new LinkedHashSet<String>();
    if (load.source() == null && load.batch() != null) {
      reads.add("row." + rowKeyOf(load.batch()));
    }
    // the order of the wire: url, headers by name, body
    var headers = resolved.headers() == null ? Map.<String, String>of() : resolved.headers();
    var ordered =
        RestDataSource.builder()
            .url(
                Stream.concat(Stream.of(resolved.url()), new TreeMap<>(headers).values().stream())
                    .filter(java.util.Objects::nonNull)
                    .collect(Collectors.joining("\n")))
            .body(resolved.body())
            .build();
    reads.addAll(readsOf(ordered).refs());
    return List.copyOf(reads);
  }

  /**
   * What is wrong with a load whose source is {@code resolved} (its catalogue entry applied; null
   * when it has none), in one sentence; null when nothing is.
   */
  public static String problemOf(
      Load load, boolean column, String partId, RestDataSource resolved) {
    var hasSource = load.source() != null;
    var hasAction = !blank(load.action());
    var batch = load.batch();
    if (!column && hasSource) {
      var filled = intoOf(load, partId);
      for (var ref : readsOf(resolved == null ? load.source() : resolved).refs()) {
        if (ref.startsWith("state.") && filled.contains(ref.substring(6).split("\\.")[0])) {
          return "A part's source cannot read what it fills (" + ref + ").";
        }
      }
    }
    if (hasSource && hasAction) {
      return "load takes a source or an action, not both.";
    }
    if (hasSource && refsOf(resolved == null ? load.source() : resolved).contains("ids")) {
      return "Only a batch reads ${ids}.";
    }
    if (column) {
      if (hasAction) {
        return "A column loads from a source, not an action.";
      }
      if (load.into() != null) {
        return "A column has no into: its value is the cell.";
      }
      if (load.resultPath() != null) {
        return "A column reads its value with source.valuePath, not resultPath.";
      }
      if (!hasSource && batch == null) {
        return "A column load needs a source or a batch.";
      }
      if (hasSource && batch != null) {
        return "A column takes a source or a batch, not both.";
      }
      if (batch != null && (blank(batch.key()) || batch.source() == null)) {
        return "batch needs a source and a key.";
      }
      var source = resolved == null ? sourceOf(load) : resolved;
      if (batch != null && readsOf(source).refs().stream().anyMatch(r -> r.startsWith("row."))) {
        return "A batch reads the page through ${ids}, not ${row.…}.";
      }
      if (!"GET".equals(methodOf(source))) {
        return "A column's source is a GET.";
      }
    } else {
      if (!hasSource && !hasAction) {
        return "load needs a source or an action.";
      }
      if (batch != null) {
        return "Only a column takes batch.";
      }
      if (load.into() != null
          && (load.into().isEmpty() || load.into().stream().anyMatch(LoadRules::blank))) {
        return "into is a list of state keys.";
      }
    }
    // a source only named here says what it reads in the catalogue
    var said = resolved == null ? sourceOf(load) : resolved;
    if (said != null
        && said.proxy()
        && !(resolved == null && blank(said.url()))
        && !readsOf(said).exact()) {
      return "A proxied source reads ${row.<path>}, ${state.<path>}, ${secret.<name>} or a batch's"
          + " ${ids} only.";
    }
    if (load.on() != null && !Load.AFTER_PAINT.equals(load.on()) && !Load.SHOWN.equals(load.on())) {
      return "on is afterPaint or shown.";
    }
    if (load.placeholder() != null
        && !List.of(Load.SKELETON, Load.SPINNER, Load.NO_PLACEHOLDER)
            .contains(load.placeholder())) {
      return "placeholder is skeleton, spinner or none.";
    }
    return null;
  }

  private static String methodOf(RestDataSource source) {
    return blank(source.method())
        ? "GET"
        : source.method().trim().toUpperCase(java.util.Locale.ROOT);
  }

  // ── the column seal ───────────────────────────────────────────────────────────────────────

  /** What a source's hash covers: METHOD, url, each header sorted by name, body, as written. */
  public static String sourceTemplateText(RestDataSource source) {
    var lines = new ArrayList<String>();
    lines.add(methodOf(source));
    lines.add(source.url() == null ? "" : source.url());
    if (source.headers() != null) {
      new TreeMap<>(source.headers()).forEach((name, value) -> lines.add(name + ":" + value));
    }
    lines.add(source.body() == null ? "" : source.body());
    return String.join("\n", lines);
  }

  public static String sourceHash(RestDataSource source) {
    try {
      return HexFormat.of()
          .formatHex(
              MessageDigest.getInstance("SHA-256")
                  .digest(sourceTemplateText(source).getBytes(StandardCharsets.UTF_8)));
    } catch (java.security.NoSuchAlgorithmException impossible) {
      throw new IllegalStateException(impossible);
    }
  }

  /** A seal of one page, route, listing, column or source never opens for another. */
  public static String columnSealOrigin(
      String pageType,
      String route,
      String listingId,
      String columnId,
      String sourceRef,
      String sourceHash) {
    return COLUMN_SEAL_ORIGIN
        + String.join(
            "|",
            encoded(pageType),
            encoded(route),
            encoded(listingId),
            encoded(columnId),
            encoded(sourceRef),
            encoded(sourceHash));
  }

  /** As the browser's {@code encodeURIComponent}. */
  public static String encoded(String text) {
    return URLEncoder.encode(text == null ? "" : text, StandardCharsets.UTF_8)
        .replace("+", "%20")
        .replace("%21", "!")
        .replace("%27", "'")
        .replace("%28", "(")
        .replace("%29", ")")
        .replace("%7E", "~");
  }

  // ── a batch ───────────────────────────────────────────────────────────────────────────────

  /** {@code ${ids}}: the distinct key texts, in order, each encoded, comma-joined. */
  public static String batchIds(List<?> values) {
    var ids = new LinkedHashSet<String>();
    for (var value : values) {
      var text = LoadPaths.keyText(value);
      if (text != null) {
        ids.add(encoded(text));
      }
    }
    return String.join(",", ids);
  }

  /** Key text → the cell's value; null when the answer is not a list. */
  public static Map<String, Object> matchBatch(
      Object answer, String itemsPath, String key, String valuePath) {
    if (!(LoadPaths.pathOf(answer, itemsPath) instanceof List<?> items)) {
      return null;
    }
    var out = new LinkedHashMap<String, Object>();
    for (var item : items) {
      if (!(item instanceof Map<?, ?> map) || !map.containsKey(key)) {
        continue;
      }
      var id = LoadPaths.keyText(map.get(key));
      if (id != null && !out.containsKey(id)) {
        var value = LoadPaths.pathOf(item, valuePath);
        out.put(id, value == LoadPaths.MISSING ? null : value);
      }
    }
    return out;
  }

  private static boolean blank(String text) {
    return text == null || text.isBlank();
  }
}
