package io.mateu.core.application.authoring;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.mateu.core.application.runaction.LoadedNodes;
import io.mateu.core.application.security.YamlAccess;
import io.mateu.core.domain.load.LoadRules;
import io.mateu.core.domain.out.fragmentmapper.mappers.Loads;
import java.io.StringReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Predicate;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.yaml.snakeyaml.DumperOptions;
import org.yaml.snakeyaml.LoaderOptions;
import org.yaml.snakeyaml.Yaml;
import org.yaml.snakeyaml.constructor.SafeConstructor;
import org.yaml.snakeyaml.error.Mark;
import org.yaml.snakeyaml.error.MarkedYAMLException;
import org.yaml.snakeyaml.nodes.MappingNode;
import org.yaml.snakeyaml.nodes.Node;
import org.yaml.snakeyaml.nodes.NodeTuple;
import org.yaml.snakeyaml.nodes.ScalarNode;
import org.yaml.snakeyaml.nodes.SequenceNode;

/**
 * Validates a YAML definition against the generated {@code specs-schema.json} and reports EVERY
 * problem with where it is — the authoring half of the MCP plane ({@code mateu_validate_uidl}).
 *
 * <p>The loader is Jackson, and Jackson tells you one thing at a time with no line (the tree is
 * converted after parsing); an invalid page then answers "Not found." This walks the composed YAML
 * node tree (which keeps positions) next to the schema instead, so a single pass reports all the
 * errors and warnings, each with a code, a message, a JSONPath and a 1-based line/column.
 *
 * <p>The rules are NORMATIVE: the .NET and Python backends implement the same walk and the shared
 * corpus {@code conformance/mcp/authoring.json} pins identical reports. They are specified in
 * {@code conformance/mcp/README.md}; keep the three in step:
 *
 * <ul>
 *   <li>scalars are typed by their raw text, not by a YAML resolver (resolvers differ between
 *       languages): a quoted scalar is a string; a plain one is null ({@code ~}, {@code null},
 *       empty), a boolean ({@code true}/{@code false} in any case), a number, or a string;
 *   <li>a string property accepts any scalar, a boolean also the strings "true"/"false", an integer
 *       or a number also their text — the coercions the loader applies; null fits anything;
 *   <li>an unknown key is a WARNING (the loader ignores it), everything that makes the loader fail
 *       is an ERROR; semantic findings (undeclared actions, references that do not resolve) are
 *       warnings.
 * </ul>
 *
 * <p>Pure: no I/O and no app state beyond the {@link ValidationContext} it is handed.
 */
public final class UidlValidator {

  /** Largest definition accepted (UTF-8 bytes); the same limit in every implementation. */
  public static final int MAX_YAML_BYTES = 262_144;

  /** Most nodes walked (an alias-bomb guard: aliases share nodes, the walk would not). */
  public static final int MAX_NODES = 100_000;

  private static final Pattern INT = Pattern.compile("[-+]?[0-9]+");
  private static final Pattern FLOAT =
      Pattern.compile("[-+]?(\\.[0-9]+|[0-9]+(\\.[0-9]*)?)([eE][-+]?[0-9]+)?");
  private static final Pattern IDENTIFIER = Pattern.compile("[A-Za-z_][A-Za-z0-9_]*");

  private static final Map<String, String> TYPED_KINDS = new LinkedHashMap<>();

  static {
    TYPED_KINDS.put("UI", "mount");
    TYPED_KINDS.put("Routes", "routes");
    TYPED_KINDS.put("Sources", "sources");
    TYPED_KINDS.put("Actions", "actions");
    TYPED_KINDS.put("Translations", "translations");
    TYPED_KINDS.put("Environment", "environment");
    TYPED_KINDS.put("Types", "types");
    TYPED_KINDS.put("Project", "project");
  }

  private final JsonNode specs;
  private final JsonNode defs;
  private final ObjectMapper om;

  public UidlValidator(JsonNode specsSchema, ObjectMapper objectMapper) {
    this.specs = specsSchema;
    this.defs = specsSchema.path("$defs");
    this.om = objectMapper;
  }

  /** Validates {@code yaml}; never throws. */
  public ObjectNode validate(String yaml, ValidationContext context) {
    return new Run(context == null ? ValidationContext.none() : context).validate(yaml);
  }

  // ── one validation ─────────────────────────────────────────────────────────────────────────

  private static final String NOT_IN_A_GRID_FIELD =
      "This column's load is not drawn inside a form's grid field: it shows blank.";

  private static final String NOT_IN_AN_OVERLAY =
      "Loads in a dialog or drawer an action returns do not load in 3.4: this part shows 'Not"
          + " available.'";

  private final class Run {

    private final ValidationContext context;
    private final ArrayNode errors = om.createArrayNode();
    private final ArrayNode warnings = om.createArrayNode();
    private String kind;
    private Set<String> declaredActions;

    /** An app shell: its flows run from the menu, with no page. */
    private boolean shell;

    private final Map<String, PageField> fields = new HashMap<>();

    /** Why a load is not drawn where the walk is; null when it is. */
    private String notDrawn;

    /** The parts everybody is drawn, by id: what a role hides may share one with another. */
    private final Set<String> parts = new HashSet<>();

    private boolean hiddenBySome;

    private int visited;
    private boolean aborted;

    Run(ValidationContext context) {
      this.context = context;
    }

    ObjectNode validate(String yaml) {
      if (yaml == null || yaml.isBlank()) {
        issue(errors, "empty", "The YAML is empty.", "$", null);
        return report();
      }
      if (yaml.getBytes(StandardCharsets.UTF_8).length > MAX_YAML_BYTES) {
        issue(
            errors,
            "too_large",
            "The YAML is larger than the " + MAX_YAML_BYTES + "-byte limit.",
            "$",
            null);
        return report();
      }
      Node root;
      try {
        var options = new LoaderOptions();
        options.setMaxAliasesForCollections(MAX_NODES);
        options.setNestingDepthLimit(1000);
        root = new Yaml(new SafeConstructor(options)).compose(new StringReader(yaml));
      } catch (MarkedYAMLException e) {
        var mark = e.getProblemMark() != null ? e.getProblemMark() : e.getContextMark();
        var problem = e.getProblem() != null ? e.getProblem() : e.getMessage();
        issue(errors, "yaml_syntax", capitalize(problem.strip()) + ".", "$", mark);
        return report();
      } catch (RuntimeException e) {
        issue(errors, "yaml_syntax", String.valueOf(e.getMessage()), "$", null);
        return report();
      }
      if (root == null || isNull(root)) {
        issue(errors, "empty", "The YAML is empty.", "$", null);
        return report();
      }
      collectFields(root);
      validateRoot(root);
      return report();
    }

    private ObjectNode report() {
      var out = om.createObjectNode();
      out.put("valid", errors.isEmpty());
      if (kind == null) {
        out.putNull("kind");
      } else {
        out.put("kind", kind);
      }
      out.set("errors", errors);
      out.set("warnings", warnings);
      return out;
    }

    // ── root classification ──────────────────────────────────────────────────────────────────

    private void validateRoot(Node root) {
      if (root instanceof SequenceNode) {
        kind = "routes";
        validateNode(root, branch(b -> "array".equals(b.path("type").asText())), "$", null);
        return;
      }
      if (!(root instanceof MappingNode mapping)) {
        unknownKind(root);
        return;
      }
      var type = scalarText(get(mapping, "type"));
      if (type != null && TYPED_KINDS.containsKey(type)) {
        kind = TYPED_KINDS.get(type);
        validateObject(mapping, branch(b -> type.equals(constOf(b))), "$", null, Map.of());
        return;
      }
      if (type != null || get(mapping, "type") != null) {
        // a component at the root: a page (or an app shell), with the page-level keys beside it
        kind = "component";
        var pageBranch = branch(b -> b.has("allOf"));
        var pageKeys = pageBranch.get("allOf").get(1).path("properties");
        shell = "AppShell".equals(type);
        prepareActionCheck(mapping, !shell);
        validateDiscriminated(mapping, defs.get("Component"), "Component", "$", pageKeys);
        return;
      }
      if (has(mapping, "layout") || has(mapping, "layoutDelta")) {
        kind = "envelope";
        prepareActionCheck(mapping, true);
        validateObject(
            mapping, branch(b -> b.path("properties").has("layout")), "$", null, Map.of());
        return;
      }
      String typeless = null;
      Predicate<JsonNode> which = null;
      if (has(mapping, "content")) {
        typeless = "partial";
        which = b -> b.path("required").toString().equals("[\"content\"]");
      } else if (has(mapping, "components")) {
        typeless = "components";
        which = b -> b.path("properties").has("components");
      } else if (has(mapping, "routes")) {
        typeless = "routes";
        which = b -> "Routes".equals(constOf(b));
      } else if (has(mapping, "actions")) {
        typeless = "actions";
        which = b -> "Actions".equals(constOf(b));
      } else if (has(mapping, "types")) {
        typeless = "types";
        which = b -> "Types".equals(constOf(b));
      } else if (has(mapping, "messages")) {
        typeless = "translations";
        which = b -> "Translations".equals(constOf(b));
      } else if (get(mapping, "sources") instanceof SequenceNode) {
        typeless = "sources";
        which = b -> "Sources".equals(constOf(b));
      } else if (get(mapping, "sources") instanceof MappingNode) {
        typeless = "environment";
        which = b -> "Environment".equals(constOf(b));
      }
      if (typeless == null) {
        unknownKind(root);
        return;
      }
      kind = typeless;
      validateObject(mapping, branch(which), "$", null, Map.of());
    }

    private void unknownKind(Node root) {
      issue(
          errors,
          "unknown_kind",
          "Cannot tell what kind of definition this is: give it a `type:` (a component such as"
              + " VerticalLayout, or a file kind such as UI, Routes or Sources), or a `layout:`,"
              + " `content:` or `components:` key.",
          "$",
          root.getStartMark());
    }

    private JsonNode branch(Predicate<JsonNode> predicate) {
      for (var branch : specs.path("oneOf")) {
        if (predicate.test(branch)) {
          return branch;
        }
      }
      throw new IllegalStateException("specs-schema.json lacks an expected root branch");
    }

    private String constOf(JsonNode branch) {
      var c = branch.path("properties").path("type").path("const");
      return c.isTextual() ? c.asText() : null;
    }

    /** The page's own declared action ids, unless a view model is named (it owns the actions). */
    private void prepareActionCheck(MappingNode root, boolean applies) {
      if (!applies || !blank(scalarText(get(root, "viewModel")))) {
        return;
      }
      declaredActions = new HashSet<>();
      if (get(root, "actions") instanceof SequenceNode list) {
        for (var item : list.getValue()) {
          if (item instanceof MappingNode action) {
            var id = scalarText(get(action, "id"));
            if (id != null) {
              declaredActions.add(id);
            }
          }
        }
      }
    }

    // ── the walk ─────────────────────────────────────────────────────────────────────────────

    private void validateNode(Node node, JsonNode schema, String path, String key) {
      if (!count(node)) {
        return;
      }
      String defName = null;
      while (schema.has("$ref")) {
        defName = schema.get("$ref").asText().substring("#/$defs/".length());
        schema = defs.path(defName);
      }
      if (isNull(node)) {
        return;
      }
      if (schema.has("oneOf")) {
        validateDiscriminated(node, schema, defName, path, null);
        return;
      }
      if (schema.has("enum")) {
        if (!(node instanceof ScalarNode scalar)) {
          wrongType(node, "a string", path);
          return;
        }
        var allowed = new ArrayList<String>();
        schema.get("enum").forEach(v -> allowed.add(v.asText()));
        if (!allowed.contains(scalar.getValue())) {
          issue(
              errors,
              "invalid_value",
              quote(scalar.getValue())
                  + " is not a valid "
                  + (key != null ? key : "value")
                  + " — use one of: "
                  + String.join(", ", allowed)
                  + ".",
              path,
              node.getStartMark());
        }
        return;
      }
      var types = typesOf(schema);
      if (!types.isEmpty() && !fits(node, types)) {
        wrongType(node, expected(types), path);
        return;
      }
      if (node instanceof MappingNode mapping
          && (schema.has("properties") || schema.has("additionalProperties"))) {
        validateObject(mapping, schema, path, defName, Map.of());
      } else if (node instanceof SequenceNode list && schema.has("items")) {
        var items = schema.get("items");
        var i = 0;
        for (var item : list.getValue()) {
          validateNode(item, items, path + "[" + i++ + "]", key);
        }
      }
    }

    private void validateDiscriminated(
        Node node, JsonNode family, String familyName, String path, JsonNode extraKeys) {
      if (!(node instanceof MappingNode mapping)) {
        wrongType(node, "a mapping", path);
        return;
      }
      var typeNode = get(mapping, "type");
      if (typeNode == null || isNull(typeNode)) {
        issue(
            errors,
            "missing_type",
            "Missing \"type\": a " + familyName + " must say which one it is.",
            path,
            mapping.getStartMark());
        return;
      }
      if (!(typeNode instanceof ScalarNode typeScalar)) {
        wrongType(typeNode, "a string", path + ".type");
        return;
      }
      var type = typeScalar.getValue();
      var candidates = new ArrayList<String>();
      String member = null;
      for (var ref : family.path("oneOf")) {
        var name = ref.path("$ref").asText().substring("#/$defs/".length());
        var c = defs.path(name).path("properties").path("type").path("const").asText(name);
        candidates.add(c);
        if (c.equals(type)) {
          member = name;
        }
      }
      if (member == null) {
        var suggestion = suggest(type, candidates);
        issue(
            errors,
            "unknown_type",
            "Unknown "
                + familyName
                + " type "
                + quote(type)
                + "."
                + (suggestion != null ? " Did you mean " + quote(suggestion) + "?" : ""),
            path + ".type",
            typeNode.getStartMark());
        return;
      }
      var extra = new LinkedHashMap<String, JsonNode>();
      if (extraKeys != null) {
        extraKeys.fields().forEachRemaining(e -> extra.put(e.getKey(), e.getValue()));
      }
      validateObject(mapping, defs.get(member), path, member, extra);
    }

    private void validateObject(
        MappingNode mapping,
        JsonNode schema,
        String path,
        String defName,
        Map<String, JsonNode> extraKeys) {
      var wasHidden = hiddenBySome;
      hiddenBySome |= get(mapping, "eyesOnly") != null;
      var properties = schema.path("properties");
      for (var required : schema.path("required")) {
        if (get(mapping, required.asText()) == null) {
          issue(
              errors,
              "missing_required",
              "Missing required key " + quote(required.asText()) + ".",
              path,
              mapping.getStartMark());
        }
      }
      var additional = schema.get("additionalProperties");
      for (NodeTuple tuple : mapping.getValue()) {
        if (aborted) {
          return;
        }
        if (!(tuple.getKeyNode() instanceof ScalarNode keyNode)) {
          continue;
        }
        var key = keyNode.getValue();
        var childPath = path + segment(key);
        var value = tuple.getValueNode();
        JsonNode propertySchema = properties.get(key);
        if (propertySchema == null) {
          propertySchema = extraKeys.get(key);
        }
        if (propertySchema != null) {
          semantic(defName, key, value, childPath);
          if ("load".equals(key)) {
            checkLoad(mapping, value, "GridColumn".equals(defName), path);
          } else if ("groupBy".equals(key) && defName != null) {
            checkGroupBy(mapping, value, childPath);
          }
          var wasIn = notDrawn;
          if ("FormField".equals(defName) && "columns".equals(key)) {
            notDrawn = NOT_IN_A_GRID_FIELD;
          } else if ("Dialog".equals(defName)
              || "Drawer".equals(defName)
              || "ConfirmDialog".equals(defName)) {
            notDrawn = NOT_IN_AN_OVERLAY;
          }
          validateNode(value, propertySchema, childPath, key);
          notDrawn = wasIn;
        } else if (additional != null && additional.isObject()) {
          validateNode(value, additional, childPath, key);
        } else if (schema.has("properties")) {
          var known = new ArrayList<String>();
          properties.fieldNames().forEachRemaining(known::add);
          known.addAll(extraKeys.keySet());
          var suggestion = suggest(key, known);
          issue(
              warnings,
              "unknown_property",
              "Unknown key "
                  + quote(key)
                  + " (ignored)."
                  + (suggestion != null
                      ? " Did you mean " + quote(suggestion) + "?"
                      : " Known keys here: " + String.join(", ", known) + "."),
              childPath,
              keyNode.getStartMark());
        }
      }
      hiddenBySome = wasHidden;
    }

    // ── what loads after the page ────────────────────────────────────────────────────────────

    /**
     * The rules every server and renderer follows ({@link LoadRules}), on the load as written; and
     * what the server cannot do with a column whose values it does not have. A key of the wrong
     * shape is the schema's to say.
     */
    private void checkLoad(MappingNode node, Node value, boolean column, String path) {
      var load = value instanceof MappingNode ? LoadedNodes.loadOf(plain(value)) : null;
      if (load == null) {
        return;
      }
      var id = scalarText(get(node, "id"));
      var problem =
          column
              ? LoadRules.problemOf(load, true, id, null)
              : id == null || id.isBlank()
                  ? Loads.NEEDS_AN_ID
                  : !hiddenBySome && !parts.add(id)
                      ? "Two parts have the id " + id + "."
                      : LoadRules.problemOf(load, false, id, null);
      if (problem != null) {
        issue(errors, "invalid_load", problem, path + ".load", value.getStartMark());
      } else if (!column && load.source() != null) {
        checkMixedAccess(LoadRules.intoOf(load, id), path + ".load", value);
      }
      if (NOT_IN_A_GRID_FIELD.equals(notDrawn)
          ? column
          // what the browser fetches itself does load there
          : NOT_IN_AN_OVERLAY.equals(notDrawn)
              && !column
              && (load.source() == null || load.source().proxy())) {
        issue(warnings, "load_not_drawn", notDrawn, path + ".load", value.getStartMark());
      }
      if (!column) {
        return;
      }
      for (var key : List.of("sortable", "filterable", "aggregate", "group")) {
        var asked = get(node, key);
        if (asked != null && !isNull(asked) && !"false".equals(scalarText(asked))) {
          issue(
              errors,
              "load_column_server_feature",
              SERVER_FEATURE,
              path + "." + key,
              asked.getStartMark());
        }
      }
    }

    private void checkGroupBy(MappingNode listing, Node value, String path) {
      var by = scalarText(value);
      if (by == null || !(get(listing, "columns") instanceof SequenceNode columns)) {
        return;
      }
      for (var one : columns.getValue()) {
        if (one instanceof MappingNode column
            && get(column, "load") instanceof Node load
            && !isNull(load)
            && by.equals(scalarText(get(column, "id")))) {
          issue(errors, "load_column_server_feature", SERVER_FEATURE, path, value.getStartMark());
          return;
        }
      }
    }

    /**
     * A source that fills a field and another whose access differs: whoever can edit only the first
     * gets the part without its load, and cannot save. It works for the others: a warning.
     */
    private void checkMixedAccess(List<String> into, String path, Node at) {
      for (var edited : into) {
        var field = fields.get(edited);
        if (field == null || field.readOnly()) {
          continue;
        }
        for (var locked : into) {
          var other = fields.get(locked);
          if (other != null && !other.rule().isEmpty() && !other.rule().equals(field.rule())) {
            issue(
                warnings,
                "load_mixes_access",
                "Users who can change "
                    + edited
                    + " but not "
                    + locked
                    + " will not get this load and cannot save: load them with an action.",
                path,
                at.getStartMark());
            return;
          }
        }
      }
    }

    private void collectFields(Node root) {
      var pending = new java.util.ArrayDeque<Map.Entry<Node, String>>();
      pending.push(Map.entry(root, ""));
      for (var left = MAX_NODES; !pending.isEmpty() && left > 0; left--) {
        var next = pending.pop();
        var rule = next.getValue();
        if (next.getKey() instanceof SequenceNode list) {
          for (var item : list.getValue()) {
            pending.push(Map.entry(item, rule));
          }
        }
        if (!(next.getKey() instanceof MappingNode map)) {
          continue;
        }
        if (get(map, "type") != null) {
          for (var key : YamlAccess.KEYS) {
            var access = YamlAccess.accessOf(plain(get(map, key)));
            if (access != null) {
              var said =
                  String.join(
                      ";",
                      names(access.roles()),
                      names(access.groups()),
                      names(access.scopes()),
                      names(access.permissions()) + "|");
              rule = rule.contains(said) ? rule : rule + said;
            }
          }
        }
        var id = scalarText(get(map, "id"));
        if (id != null && "FormField".equals(scalarText(get(map, "type")))) {
          fields.put(id, new PageField("true".equals(scalarText(get(map, "readOnly"))), rule));
        }
        for (var tuple : map.getValue()) {
          pending.push(Map.entry(tuple.getValueNode(), rule));
        }
      }
    }

    // ── semantic checks ──────────────────────────────────────────────────────────────────────

    private void semantic(String defName, String key, Node value, String path) {
      var text = scalarText(value);
      if (blank(text)) {
        return;
      }
      if ("when".equals(key) && STEP_DEFS.contains(defName)) {
        condition(text, path, value);
        return;
      }
      if ("ref".equals(key) && "RestDataSource".equals(defName)) {
        resolves(
            context.source(),
            text,
            "unresolved_source",
            "Source " + quote(text) + " is not in the source catalogue (sources.yaml).",
            path,
            value);
      } else if ("ref".equals(key) && "Partial".equals(defName)) {
        resolves(
            context.partial(),
            text,
            "unresolved_partial",
            "Partial " + quote(text) + " does not exist (specs/ui/partials/).",
            path,
            value);
      } else if ("ref".equals(key) && "ComponentRef".equals(defName)) {
        resolves(
            context.component(),
            text,
            "unresolved_component",
            "Component "
                + quote(text)
                + " is not in the business component catalogue (components.yaml).",
            path,
            value);
      } else if (("url".equals(key) || "body".equals(key)) && "RestDataSource".equals(defName)) {
        proxySafe(text, path, value);
        if ("url".equals(key)) {
          originSafe(text, path, value);
        }
      } else if ("fieldType".equals(key)) {
        resolves(
            context.fieldType(),
            text,
            "unresolved_field_type",
            "Field type " + quote(text) + " is not in the field type catalogue (types.yaml).",
            path,
            value);
      } else if (declaredActions != null
          && ("actionId".equals(key) || key.endsWith("ActionId"))
          && !declaredActions.contains(text)
          && (context.action() == null || !context.action().test(text))) {
        issue(
            warnings,
            "undeclared_action",
            "Action "
                + quote(text)
                + " is not declared in this page's actions: (or the action catalogue); it only"
                + " runs if the view model bound to the page has an action of that name.",
            path,
            value.getStartMark());
      }
    }

    /**
     * A step's {@code when:} (flows that wait): a call the browser's evaluator does not allow makes
     * the condition unknown, so the step never runs; in an app shell's flow (a menu) there is no
     * page, so {@code state} and {@code data} are empty. Both are warnings: the flow still runs.
     */
    private void condition(String expr, String path, Node at) {
      var unsupported = unsupportedConditionCall(expr);
      if (unsupported != null) {
        issue(
            warnings,
            "unsupported_condition",
            "Condition "
                + quote(expr)
                + " uses "
                + unsupported
                + ": a step's when: may call only "
                + String.join(", ", CONDITION_METHODS)
                + " and Math."
                + String.join("/", CONDITION_MATH)
                + ". Anything else makes the condition unknown, and the step is skipped.",
            path,
            at.getStartMark());
      }
      if (shell && PAGE_READ.matcher(stripStrings(expr)).find()) {
        issue(
            warnings,
            "menu_condition_reads_page",
            "Condition "
                + quote(expr)
                + " reads state or data, but a menu flow has no page: both are empty here. Read"
                + " appState, appData or route instead.",
            path,
            at.getStartMark());
      }
    }

    /**
     * A source template the SERVER cannot evaluate the way the browser does: on a proxied source
     * (proxy: true, or an environment overlay that flips it) such a placeholder renders empty —
     * paging, filters or ids silently missing. The server evaluates the subset of {@link
     * io.mateu.core.domain.ProxyExpression}; {@code data}/{@code appState}/{@code appData} exist
     * only in the browser.
     */
    private void proxySafe(String template, String path, Node at) {
      var matcher = PLACEHOLDER.matcher(template);
      while (matcher.find()) {
        var expr = matcher.group(1).trim();
        String why = null;
        if (CLIENT_ONLY_ROOT.matcher(expr).find()) {
          why = "reads data/appState/appData, which only the browser has";
        } else if (!io.mateu.core.domain.ProxyExpression.isSupported(expr)) {
          why = "uses syntax outside what the server evaluates";
        }
        if (why != null) {
          issue(
              warnings,
              "proxy_unsafe_template",
              "${"
                  + expr
                  + "} "
                  + why
                  + ": if this source is proxied (proxy: true, or an environment flips it) it is"
                  + " sent empty.",
              path,
              at.getStartMark());
        }
      }
    }

    /**
     * A url whose HOST a client value would choose ({@code ${state.host}/x}, {@code
     * https://${String(state.h)}/x}): the proxied leg refuses to call it (only a {@code
     * ${secret.X}} may name the origin), so the source would fail as soon as it is proxied.
     */
    private void originSafe(String template, String path, Node at) {
      var expr = io.mateu.core.domain.UrlOrigin.clientChosen(template);
      if (expr != null) {
        issue(
            warnings,
            "proxy_unsafe_template",
            "${"
                + expr
                + "} chooses the origin of the url: only a ${secret.X} may name the host, so if"
                + " this source is proxied (proxy: true, or an environment flips it) the call is"
                + " refused.",
            path,
            at.getStartMark());
      }
    }

    private static final java.util.regex.Pattern PLACEHOLDER =
        java.util.regex.Pattern.compile("\\$\\{([^}]+)}");
    private static final java.util.regex.Pattern CLIENT_ONLY_ROOT =
        java.util.regex.Pattern.compile("(?<![\\w$.])(data|appState|appData)\\s*(\\.|\\?\\.|\\[)");

    private void resolves(
        Predicate<String> known, String name, String code, String message, String path, Node at) {
      if (known != null && !known.test(name)) {
        issue(warnings, code, message, path, at.getStartMark());
      }
    }

    // ── helpers ──────────────────────────────────────────────────────────────────────────────

    private boolean count(Node node) {
      if (aborted) {
        return false;
      }
      if (++visited > MAX_NODES) {
        aborted = true;
        issue(
            errors,
            "too_complex",
            "The YAML is too complex to validate (more than " + MAX_NODES + " nodes).",
            "$",
            null);
        return false;
      }
      return true;
    }

    private void wrongType(Node node, String expected, String path) {
      issue(
          errors,
          "wrong_type",
          "Expected " + expected + ", found " + found(node) + ".",
          path,
          node.getStartMark());
    }

    private void issue(ArrayNode into, String code, String message, String path, Mark mark) {
      var issue = into.addObject();
      issue.put("code", code);
      issue.put("message", message);
      issue.put("path", path);
      if (mark != null) {
        issue.put("line", mark.getLine() + 1);
        issue.put("column", mark.getColumn() + 1);
      }
    }
  }

  // ── scalar typing (normative, see the class javadoc) ───────────────────────────────────────

  // ── a step's when: (the browser's evaluateCondition, libs/mateu expression.ts) ────────────

  private static final Set<String> STEP_DEFS =
      Set.of("Navigate", "Emit", "CloseOverlay", "RunAction", "MarkClean", "MarkDirty");

  /** The calls a condition may make (expression.ts CONDITION_METHODS / CONDITION_MATH). */
  static final List<String> CONDITION_METHODS =
      List.of("includes", "startsWith", "endsWith", "toLowerCase", "toUpperCase", "trim");

  static final List<String> CONDITION_MATH = List.of("abs", "min", "max", "round", "floor", "ceil");

  private static final Pattern CALL =
      Pattern.compile("(Math\\s*\\.\\s*)?(\\.\\s*|\\?\\.\\s*)?([A-Za-z_$][A-Za-z0-9_$]*)\\s*\\(");

  private static final Pattern PAGE_READ =
      Pattern.compile("(?<![A-Za-z0-9_$.])(state|data)\\s*(\\?\\.|\\.|\\[)");

  private static final Pattern STRING_LITERAL =
      Pattern.compile("'(?:[^'\\\\]|\\\\.)*'|\"(?:[^\"\\\\]|\\\\.)*\"|`(?:[^`\\\\]|\\\\.)*`");

  private static String stripStrings(String expr) {
    return STRING_LITERAL.matcher(expr).replaceAll("''");
  }

  /** The first call or arrow a condition may not use, in words; null when there is none. */
  static String unsupportedConditionCall(String expr) {
    var code = stripStrings(expr);
    if (code.contains("=>")) {
      return "a function (=>)";
    }
    var calls = CALL.matcher(code);
    while (calls.find()) {
      var name = calls.group(3);
      if (calls.group(1) != null) {
        if (!CONDITION_MATH.contains(name)) {
          return "Math." + name + "()";
        }
      } else if (calls.group(2) != null) {
        if (!CONDITION_METHODS.contains(name)) {
          return "." + name + "()";
        }
      } else if (!"Math".equals(name)) {
        return name + "()";
      }
    }
    return null;
  }

  private static boolean isNull(Node node) {
    if (!(node instanceof ScalarNode scalar) || !isPlain(scalar)) {
      return false;
    }
    var v = scalar.getValue();
    return v.isEmpty() || v.equals("~") || v.equalsIgnoreCase("null");
  }

  private static boolean isPlain(ScalarNode scalar) {
    return scalar.getScalarStyle() == DumperOptions.ScalarStyle.PLAIN;
  }

  private static List<String> typesOf(JsonNode schema) {
    var type = schema.get("type");
    var out = new ArrayList<String>();
    if (type == null) {
      return out;
    }
    if (type.isArray()) {
      type.forEach(t -> out.add(t.asText()));
    } else {
      out.add(type.asText());
    }
    return out;
  }

  private static boolean fits(Node node, List<String> types) {
    for (var type : types) {
      var ok =
          switch (type) {
            case "object" -> node instanceof MappingNode;
            case "array" -> node instanceof SequenceNode;
            case "string" -> node instanceof ScalarNode;
            case "boolean" ->
                node instanceof ScalarNode s
                    && (s.getValue().equalsIgnoreCase("true")
                        || s.getValue().equalsIgnoreCase("false"));
            case "integer" ->
                node instanceof ScalarNode s && INT.matcher(s.getValue().strip()).matches();
            case "number" ->
                node instanceof ScalarNode s
                    && (INT.matcher(s.getValue().strip()).matches()
                        || FLOAT.matcher(s.getValue().strip()).matches());
            default -> true;
          };
      if (ok) {
        return true;
      }
    }
    return false;
  }

  private static String expected(List<String> types) {
    var words = new ArrayList<String>();
    for (var type : types) {
      words.add(
          switch (type) {
            case "string" -> "a string";
            case "boolean" -> "a boolean";
            case "integer" -> "an integer";
            case "number" -> "a number";
            case "object" -> "a mapping";
            case "array" -> "a list";
            default -> type;
          });
    }
    if (words.size() == 1) {
      return words.get(0);
    }
    return String.join(", ", words.subList(0, words.size() - 1))
        + " or "
        + words.get(words.size() - 1);
  }

  private static String found(Node node) {
    if (node instanceof MappingNode) {
      return "a mapping";
    }
    if (node instanceof SequenceNode) {
      return "a list";
    }
    return quote(((ScalarNode) node).getValue());
  }

  /** A value in a message: double-quoted, with {@code \} and {@code "} escaped. */
  public static String quote(String value) {
    return "\"" + value.replace("\\", "\\\\").replace("\"", "\\\"") + "\"";
  }

  /** A JSONPath segment for a mapping key. */
  static String segment(String key) {
    return IDENTIFIER.matcher(key).matches()
        ? "." + key
        : "['" + key.replace("\\", "\\\\").replace("'", "\\'") + "']";
  }

  /**
   * The closest candidate (case-insensitive; equal ignoring case first, else the smallest edit
   * distance ≤ 2 that is also shorter than the value; ties go to the earlier candidate), or null.
   */
  public static String suggest(String value, List<String> candidates) {
    var lower = value.toLowerCase(java.util.Locale.ROOT);
    for (var c : candidates) {
      if (c.toLowerCase(java.util.Locale.ROOT).equals(lower)) {
        return c;
      }
    }
    String best = null;
    var bestDistance = Integer.MAX_VALUE;
    for (var c : candidates) {
      var d = levenshtein(lower, c.toLowerCase(java.util.Locale.ROOT));
      if (d < bestDistance) {
        bestDistance = d;
        best = c;
      }
    }
    return best != null && bestDistance <= 2 && bestDistance < value.length() ? best : null;
  }

  static int levenshtein(String a, String b) {
    var previous = new int[b.length() + 1];
    var current = new int[b.length() + 1];
    for (var j = 0; j <= b.length(); j++) {
      previous[j] = j;
    }
    for (var i = 1; i <= a.length(); i++) {
      current[0] = i;
      for (var j = 1; j <= b.length(); j++) {
        var cost = a.charAt(i - 1) == b.charAt(j - 1) ? 0 : 1;
        current[j] =
            Math.min(Math.min(current[j - 1] + 1, previous[j] + 1), previous[j - 1] + cost);
      }
      var swap = previous;
      previous = current;
      current = swap;
    }
    return previous[b.length()];
  }

  private static final String SERVER_FEATURE =
      "A column that loads after its rows cannot be sorted, filtered, grouped or totalled by the"
          + " server.";

  /**
   * A field of the page: whether it is read-only for everybody, and the access rules on it and on
   * what holds it, as text (empty: none).
   */
  private record PageField(boolean readOnly, String rule) {}

  private static String names(java.util.Collection<String> names) {
    return names == null ? "" : names.stream().sorted().collect(Collectors.joining(","));
  }

  /** A node as the loader reads it. */
  private JsonNode plain(Node node) {
    if (node instanceof MappingNode map) {
      var out = om.createObjectNode();
      for (var tuple : map.getValue()) {
        if (tuple.getKeyNode() instanceof ScalarNode key) {
          out.set(key.getValue(), plain(tuple.getValueNode()));
        }
      }
      return out;
    }
    if (node instanceof SequenceNode list) {
      var out = om.createArrayNode();
      list.getValue().forEach(item -> out.add(plain(item)));
      return out;
    }
    if (!(node instanceof ScalarNode scalar) || isNull(node)) {
      return om.nullNode();
    }
    if (isPlain(scalar) && INT.matcher(scalar.getValue()).matches()) {
      return om.getNodeFactory().numberNode(new java.math.BigInteger(scalar.getValue()));
    }
    return isPlain(scalar)
            && ("true".equals(scalar.getValue()) || "false".equals(scalar.getValue()))
        ? om.getNodeFactory().booleanNode("true".equals(scalar.getValue()))
        : om.getNodeFactory().textNode(scalar.getValue());
  }

  private static Node get(MappingNode mapping, String key) {
    for (var tuple : mapping.getValue()) {
      if (tuple.getKeyNode() instanceof ScalarNode k && k.getValue().equals(key)) {
        return tuple.getValueNode();
      }
    }
    return null;
  }

  private static boolean has(MappingNode mapping, String key) {
    return get(mapping, key) != null;
  }

  private static String scalarText(Node node) {
    return node instanceof ScalarNode scalar && !isNull(scalar) ? scalar.getValue() : null;
  }

  private static boolean blank(String s) {
    return s == null || s.isBlank();
  }

  private static String capitalize(String s) {
    return s.isEmpty() ? s : Character.toUpperCase(s.charAt(0)) + s.substring(1);
  }
}
