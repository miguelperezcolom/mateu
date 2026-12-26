package io.mateu.uidl.schema;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.mateu.uidl.fluent.Component;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.lang.reflect.ParameterizedType;
import java.lang.reflect.RecordComponent;
import java.lang.reflect.Type;
import java.net.URISyntaxException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.stream.Stream;

/**
 * Builds {@code uidl-schema.json} by reflecting over the UIDL component records, instead of keeping
 * it as a hand-written file.
 *
 * <p>Why generated: the schema is the public contract for authoring UIs in YAML/JSON (editors point
 * their IntelliSense at it), and a hand-maintained mirror of a growing catalog drifts silently — it
 * was written in one commit and never updated while the catalog nearly doubled. A generated schema
 * is an <em>artifact</em>: it cannot disagree with the code, because it is derived from it.
 *
 * <p>Deliberately NOT in the schema (see {@link #EXCLUDED}): wire plumbing that a YAML author never
 * writes by hand.
 */
public final class UidlSchemaGenerator {

  /**
   * Components that exist in the catalog but are NOT part of the YAML/JSON authoring surface.
   *
   * <ul>
   *   <li>{@code ServerSideComponent} / {@code ModelViewComponent} — wire plumbing: the server
   *       emits them, an author never writes them.
   *   <li>{@code PageView} — the page envelope. A YAML page is declared with {@code viewModel} +
   *       {@code layout}, so exposing the envelope as a content component too would give two ways
   *       to say the same thing.
   *   <li>{@code LoadedPart} — what a component with a {@code load:} is in the model; the author
   *       writes the {@code load:} on the component itself.
   * </ul>
   */
  public static final Set<String> EXCLUDED =
      Set.of("ServerSideComponent", "ModelViewComponent", "PageView", "LoadedPart");

  private static final ObjectMapper MAPPER = new ObjectMapper();

  /**
   * Schema version, emitted as a top-level {@code "version"} on every generated schema. Mirrors the
   * wire major ({@code UIIncrementDto.WIRE_VERSION} = "3.0"): additive within a major, bumped only
   * on a breaking change. Kept as a plain field rather than folded into {@code $id}, so the
   * published schema URLs (and the editors pointing at them) stay stable.
   */
  private static final String SCHEMA_VERSION = "3.0";

  /** $defs being built, sorted by name so the output is byte-stable across runs. */
  private final Map<String, ObjectNode> defs = new TreeMap<>();

  /** Every UIDL class, scanned once: needed to resolve an interface into its implementations. */
  private final List<Class<?>> catalog = classesUnder("io.mateu.uidl");

  /** Which class owns each $def name — two UIDL types may share a simple name. */
  private final Map<String, Class<?>> owners = new java.util.HashMap<>();

  /**
   * The $def name of a type: its simple name, unless another UIDL type already claimed it — {@code
   * data.Step} (a ProgressSteps dot) and {@code fluent.Step} (a flow verb) both exist, and keying
   * by simple name alone made ProgressSteps.steps point at the flow verbs, so an editor flagged
   * every valid step. The later claimant gets its package as a prefix ({@code DataStep}).
   */
  private String defName(Class<?> type) {
    var name = type.getSimpleName();
    var owner = owners.putIfAbsent(name, type);
    if (owner == null || owner.equals(type)) {
      return name;
    }
    var pkg = type.getPackageName();
    var segment = pkg.substring(pkg.lastIndexOf('.') + 1);
    var qualified = Character.toUpperCase(segment.charAt(0)) + segment.substring(1) + name;
    owners.putIfAbsent(qualified, type);
    return qualified;
  }

  private UidlSchemaGenerator() {}

  /** Generates the whole schema document. */
  public static ObjectNode generate() {
    var generator = new UidlSchemaGenerator();
    var components = componentRecords();

    for (var component : components) {
      generator.defineDiscriminated(component);
    }

    var componentDef = MAPPER.createObjectNode();
    componentDef.put(
        "description",
        "Any UI component. Use the 'type' field to indicate the concrete component.");
    ArrayNode oneOf = componentDef.putArray("oneOf");
    components.stream()
        .map(Class::getSimpleName)
        .sorted()
        .forEach(name -> oneOf.addObject().put("$ref", "#/$defs/" + name));
    generator.defs.put("Component", componentDef);
    addFieldTypeReference(generator.defs);

    var root = MAPPER.createObjectNode();
    root.put("$schema", "http://json-schema.org/draft-07/schema#");
    root.put("$id", "https://mateu.io/uidl/schema.json");
    root.put("version", SCHEMA_VERSION);
    root.put("title", "Mateu UIDL Schema");
    root.put(
        "description",
        "JSON Schema for Mateu UI Definition Language (UIDL) components. Use the 'type'"
            + " discriminator field to identify the concrete component type. GENERATED from the"
            + " component records by UidlSchemaGenerator — do not edit by hand.");
    root.putArray("oneOf").addObject().put("$ref", "#/$defs/Component");
    var defsNode = root.putObject("$defs");
    generator.defs.forEach(defsNode::set);
    return root;
  }

  /**
   * The ONE authored key that is not a record component: {@code fieldType}, on a form field and a
   * grid column, naming an entry of the field type catalogue ({@code types.yaml}). It is resolved
   * before the tree becomes components (the type's attributes become the field's defaults) and
   * never reaches the record or the wire — so it is added here rather than to the records, which
   * would otherwise carry a key nothing reads.
   */
  static void addFieldTypeReference(Map<String, ObjectNode> defs) {
    for (var name : List.of("FormField", "GridColumn")) {
      var def = defs.get(name);
      if (def != null && def.get("properties") instanceof ObjectNode properties) {
        properties
            .putObject("fieldType")
            .put("type", "string")
            .put(
                "description",
                "The id of a field type of the app's catalogue (specs/ui/types.yaml): its"
                    + " attributes are this field's defaults, and what the field declares itself"
                    + " wins.");
      }
    }
  }

  /**
   * The schema of the authored FIELD TYPE catalogue ({@code specs/ui/types.yaml}), derived from
   * {@link io.mateu.uidl.data.FieldTypeEntry} — a {@code types:} envelope (optionally {@code type:
   * Types}) or a bare list, like the source catalogue.
   */
  public static ObjectNode generateTypes() {
    var generator = new UidlSchemaGenerator();
    generator.defineValueRecord(io.mateu.uidl.data.FieldTypeEntry.class);

    var list = MAPPER.createObjectNode().put("type", "array");
    list.putObject("items").put("$ref", "#/$defs/FieldTypeEntry");

    var root = MAPPER.createObjectNode();
    root.put("$schema", "http://json-schema.org/draft-07/schema#");
    root.put("$id", "https://mateu.io/uidl/types-schema.json");
    root.put("version", SCHEMA_VERSION);
    root.put("title", "Mateu field type catalogue");
    root.put(
        "description",
        "JSON Schema for a mount's field type catalogue — the domain vocabulary (OrderStatus,"
            + " Money, Email): what a concept looks like as a field or a column, declared once. A"
            + " FormField or GridColumn references one by `fieldType: <id>`; the type's attributes"
            + " are its defaults and the field's own win. GENERATED from FieldTypeEntry by"
            + " UidlSchemaGenerator — do not edit by hand.");
    var oneOf = root.putArray("oneOf");
    oneOf.add(typesEnvelope(list));
    oneOf.add(list);
    var defsNode = root.putObject("$defs");
    generator.defs.forEach(defsNode::set);
    return root;
  }

  private static ObjectNode typesEnvelope(ObjectNode list) {
    var envelope = MAPPER.createObjectNode();
    envelope.put("type", "object");
    var props = envelope.putObject("properties");
    props.putObject("type").put("const", "Types");
    props.set("types", list.deepCopy());
    envelope.putArray("required").add("types");
    return envelope;
  }

  /** Every component record that belongs to the authoring surface, sorted by simple name. */
  public static List<Class<?>> componentRecords() {
    var found = new ArrayList<Class<?>>();
    for (var type : classesUnder("io.mateu.uidl")) {
      if (type.isRecord()
          && Component.class.isAssignableFrom(type)
          && !EXCLUDED.contains(type.getSimpleName())) {
        found.add(type);
      }
    }
    found.sort(java.util.Comparator.comparing(Class::getSimpleName));
    return found;
  }

  /** A record that travels with a {@code type} discriminator: a Component or a union member. */
  private void defineDiscriminated(Class<?> type) {
    var node = MAPPER.createObjectNode();
    // The record's own Javadoc, first sentence: what the component catalogue (and an editor's
    // hover) says it is. Read from the source next to the code, never kept by hand.
    var description = JavadocDescriptions.of(type);
    if (description != null) {
      node.put("description", description);
    }
    node.put("type", "object");
    node.putArray("required").add("type");
    var properties = node.putObject("properties");
    properties.putObject("type").put("type", "string").put("const", type.getSimpleName());
    for (RecordComponent recordComponent : type.getRecordComponents()) {
      if ("type".equals(recordComponent.getName())) {
        continue; // the discriminator is emitted above
      }
      properties.set(
          recordComponent.getName(),
          schemaFor(recordComponent.getType(), recordComponent.getGenericType()));
    }
    if (Component.class.isAssignableFrom(type)) {
      properties.set("note", NOTE.deepCopy());
      if (!properties.has("load")) {
        // on any component: the loader wraps it in a LoadedPart
        defineValueRecord(io.mateu.uidl.data.Load.class);
        properties.set(
            "load",
            MAPPER
                .createObjectNode()
                .put("$ref", "#/$defs/Load")
                .put(
                    "description",
                    "How this part loads after the page: from a source or with an action."));
      }
      // The access overlay every component accepts (the data twin of @EyesOnly/@ReadOnlyUnless/
      // @DisabledUnless): read off the tree by the server's YamlAccess pass, never a record
      // component — so it is added here, like `note`, or an editor would flag a valid file.
      defineValueRecord(io.mateu.uidl.data.Access.class);
      properties.set(
          "eyesOnly",
          accessRef(
              "Who may SEE this component: removed for a caller whose token does not satisfy it"
                  + " (roles/groups/scopes/permissions — AND across, OR within). Decided on the"
                  + " server."));
      properties.set(
          "readOnlyUnless",
          accessRef(
              "Read-only (with every field under it) unless the caller satisfies it; the server"
                  + " also ignores the client's value for a locked field."));
      properties.set(
          "disabledUnless",
          accessRef(
              "Disabled unless the caller satisfies it (a FormField, which has no disabled state,"
                  + " becomes read-only)."));
    }
    if (io.mateu.uidl.interfaces.Actionable.class.isAssignableFrom(type)) {
      defineValueRecord(io.mateu.uidl.data.Access.class);
      properties.set(
          "access",
          accessRef(
              "Who may see this menu item: it is not sent to a caller whose token does not"
                  + " satisfy it. A RouteLink with none inherits its route's `access:`."));
    }
    defs.put(defName(type), node);
  }

  /** A {@code $ref} to the {@code Access} record, with a description. */
  private static ObjectNode accessRef(String description) {
    return MAPPER.createObjectNode().put("$ref", "#/$defs/Access").put("description", description);
  }

  /**
   * An authoring-only key every component accepts: the author's intent for that piece of the screen
   * ("must be unique", "only managers can change this"). It is for the people and the agents
   * reading the file — the visual editor shows it and puts it in the prompts it writes — and
   * nothing renders it: the YAML mapper ignores it (unknown properties are not an error there) and
   * so does the browser's expander. It is not a record component, so it has to be added here, or an
   * editor pointed at the schema could not tell a note from a typo.
   */
  private static final ObjectNode NOTE =
      MAPPER
          .createObjectNode()
          .put("type", "string")
          .put(
              "description",
              "A design note: what this piece of the screen is meant to do. For the people and"
                  + " agents reading the file (the visual editor puts notes in the prompts it"
                  + " writes); never rendered.");

  /**
   * The schema of one field. Component-typed fields become a {@code $ref} to the polymorphic
   * Component; nested records and enums get their own $def (emitted on first sight); anything the
   * generator cannot describe becomes the permissive empty schema rather than a wrong constraint —
   * a schema that rejects valid YAML is worse than one that accepts too much.
   */
  private ObjectNode schemaFor(Class<?> raw, Type generic) {
    var node = MAPPER.createObjectNode();

    if (Component.class.isAssignableFrom(raw) || Component.class.equals(raw)) {
      return node.put("$ref", "#/$defs/Component");
    }
    if (raw == String.class || raw == CharSequence.class) {
      return node.put("type", "string");
    }
    if (raw == boolean.class || raw == Boolean.class) {
      return node.put("type", "boolean");
    }
    if (raw == int.class
        || raw == Integer.class
        || raw == long.class
        || raw == Long.class
        || raw == short.class
        || raw == Short.class) {
      return node.put("type", "integer");
    }
    if (raw == double.class || raw == Double.class || raw == float.class || raw == Float.class) {
      return node.put("type", "number");
    }
    if (raw.isEnum()) {
      defineEnum(raw);
      return node.put("$ref", "#/$defs/" + defName(raw));
    }
    if (Collection.class.isAssignableFrom(raw)) {
      node.put("type", "array");
      var itemType = typeArgument(generic, 0);
      node.set(
          "items", itemType == null ? MAPPER.createObjectNode() : schemaFor(itemType, itemType));
      return node;
    }
    if (Map.class.isAssignableFrom(raw)) {
      return node.put("type", "object");
    }
    if (raw.isRecord() && raw.getName().startsWith("io.mateu.uidl")) {
      defineValueRecord(raw);
      return node.put("$ref", "#/$defs/" + defName(raw));
    }
    // A UIDL interface used as a field type is a second polymorphic family (Actionable, UserTrigger
    // …): describe it as a union of its record implementations, exactly like Component.
    if (raw.isInterface() && raw.getName().startsWith("io.mateu.uidl")) {
      definePolymorphic(raw);
      return node.put("$ref", "#/$defs/" + defName(raw));
    }
    // Callables, Suppliers, Object, java.time, anything else: describe nothing rather than wrongly.
    return node;
  }

  /**
   * A UIDL interface used as a field type: a union of the record implementations found in the
   * catalog, each carrying the {@code type} discriminator the wire uses to tell them apart. An
   * interface with no record implementation (a pure marker) describes nothing rather than an empty
   * union, which would reject every value.
   */
  private void definePolymorphic(Class<?> type) {
    if (defs.containsKey(defName(type))) {
      return;
    }
    defs.put(defName(type), MAPPER.createObjectNode()); // placeholder: breaks cycles
    var implementations =
        catalog.stream()
            .filter(Class::isRecord)
            .filter(type::isAssignableFrom)
            .filter(candidate -> !EXCLUDED.contains(candidate.getSimpleName()))
            .sorted(java.util.Comparator.comparing(Class::getSimpleName))
            .toList();
    if (implementations.isEmpty()) {
      return;
    }
    var node = MAPPER.createObjectNode();
    node.put("description", "One of the " + type.getSimpleName() + " implementations.");
    var oneOf = node.putArray("oneOf");
    for (var implementation : implementations) {
      defineDiscriminated(implementation);
      oneOf.addObject().put("$ref", "#/$defs/" + defName(implementation));
    }
    defs.put(defName(type), node);
  }

  private void defineEnum(Class<?> type) {
    if (defs.containsKey(defName(type))) {
      return;
    }
    var node = MAPPER.createObjectNode();
    node.put("type", "string");
    var values = node.putArray("enum");
    for (var constant : type.getEnumConstants()) {
      values.add(((Enum<?>) constant).name());
    }
    defs.put(defName(type), node);
  }

  /**
   * A non-component record used as a field type (Option, Sort, ChartData…). No {@code required}
   * list: these are authored piecemeal in YAML and an over-strict schema would reject valid files.
   */
  private void defineValueRecord(Class<?> type) {
    if (defs.containsKey(defName(type))) {
      return;
    }
    defs.put(defName(type), MAPPER.createObjectNode()); // placeholder: breaks record cycles
    var node = MAPPER.createObjectNode();
    node.put("type", "object");
    var properties = node.putObject("properties");
    for (RecordComponent recordComponent : type.getRecordComponents()) {
      properties.set(
          recordComponent.getName(),
          schemaFor(recordComponent.getType(), recordComponent.getGenericType()));
    }
    if (type == io.mateu.uidl.data.Load.class) {
      // `placeholder: {skeleton: 4}` says the kind and how many
      properties.putObject("placeholder").putArray("type").add("string").add("object");
    }
    defs.put(defName(type), node);
  }

  private static Class<?> typeArgument(Type generic, int index) {
    if (generic instanceof ParameterizedType parameterized) {
      var arguments = parameterized.getActualTypeArguments();
      if (index < arguments.length && arguments[index] instanceof Class<?> argument) {
        return argument;
      }
    }
    return null;
  }

  /** Loads every class under a package from the directory this module compiled into. */
  private static List<Class<?>> classesUnder(String packageName) {
    Path classesDir;
    try {
      classesDir =
          Path.of(Component.class.getProtectionDomain().getCodeSource().getLocation().toURI());
    } catch (URISyntaxException e) {
      throw new IllegalStateException("cannot locate the uidl classes directory", e);
    }
    var prefix = packageName.replace('.', '/');
    var result = new ArrayList<Class<?>>();
    try (Stream<Path> paths = Files.walk(classesDir.resolve(prefix))) {
      paths
          .filter(path -> path.toString().endsWith(".class"))
          .map(path -> classesDir.relativize(path).toString())
          .map(relative -> relative.substring(0, relative.length() - ".class".length()))
          .map(relative -> relative.replace(java.io.File.separatorChar, '.').replace('/', '.'))
          .sorted()
          .forEach(
              className -> {
                try {
                  result.add(
                      Class.forName(className, false, UidlSchemaGenerator.class.getClassLoader()));
                } catch (Throwable ignored) {
                  // Classes whose optional dependencies are absent (reactor, validation) simply do
                  // not take part in the schema.
                }
              });
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
    return result;
  }

  /**
   * {@code display:} on a route: {@code page} (its own page, a level the user drills into) or
   * {@code slot} (its parent screen's slot, a record master's tab) — an enum, so an editor offers
   * both and flags a typo instead of the loader warning about it at startup.
   */
  private static void describeDisplay(ObjectNode routeEntryProps) {
    var display = routeEntryProps.putObject("display");
    display.put("type", "string");
    display.putArray("enum").add("page").add("slot");
    display.put(
        "description",
        "How a CHILD route is shown: `page` — its own page, a level the user drills into, with every"
            + " ancestor's path parameters still in the `route` scope — or `slot` — the content of its"
            + " parent screen's slot (a record master's tab). Default: `slot` under an @App(TABS)"
            + " record master, `page` otherwise.");
  }

  /**
   * {@code title:} and {@code kind:} on a route: how the level names itself in the trail, and
   * whether it is a collection or a record — the latter an enum, like {@code display:}.
   */
  private static void describeLevel(ObjectNode routeEntryProps) {
    var title = routeEntryProps.putObject("title");
    title.put("type", "string");
    title.put(
        "description",
        "How this level names itself in the trail (the breadcrumb of the levels navigated): literal"
            + " text or a template over the `route` scope (`Order ${route.orderId}`). A template"
            + " reading other data (`${data.customer.name}`) is filled by the client with the title"
            + " the user saw, else the id. Default: the layout's title, else the view model's"
            + " @Title, else (a collection) its segment.");
    var kind = routeEntryProps.putObject("kind");
    kind.put("type", "string");
    kind.putArray("enum").add("collection").add("record");
    kind.put(
        "description",
        "What this level is in the trail: `collection` (a list or a tree) or `record`. Default: a"
            + " route ending in a `:param` is a record, any other a collection.");
  }

  /**
   * The schema of a mount's route registry ({@code specs/ui/routes.yaml}), derived from {@link
   * io.mateu.uidl.data.RouteEntry} the same way — so the file that binds URLs to definitions gets
   * the same editor validation and completion as the definitions themselves.
   *
   * <p>Both shapes the loader accepts are described: a {@code routes:} envelope and a bare list.
   */
  public static ObjectNode generateRoutes() {
    var generator = new UidlSchemaGenerator();
    generator.defineValueRecord(io.mateu.uidl.data.RouteEntry.class);
    // `layout:` is the authoring key for the layout file. The record field is `definition` (the
    // wire key), so the reflected schema only knows `definition` — replace it with `layout` here.
    var routeEntryProps = (ObjectNode) generator.defs.get("RouteEntry").get("properties");
    routeEntryProps
        .putObject("layout")
        .put("type", "string")
        .put(
            "description",
            "The UI definition (layout) this route renders. May be omitted when the view model supplies its own tree. A"
                + " definition shared by several routes lives in its own file and is named here.");
    routeEntryProps.remove("definition");
    describeDisplay(routeEntryProps);
    describeLevel(routeEntryProps);

    allowSourceShorthand(routeEntryProps);

    var entryRef = MAPPER.createObjectNode().put("$ref", "#/$defs/RouteEntry");
    var list = MAPPER.createObjectNode().put("type", "array");
    list.set("items", entryRef);

    var envelope = MAPPER.createObjectNode();
    envelope.put("type", "object");
    var envelopeProps = envelope.putObject("properties");
    // The optional `type: Routes` discriminator — uniform with the mount (UI) and app (AppShell)
    // files, so every specs/ui file can be told apart by its `type`. A bare list has no room for
    // it.
    envelopeProps.putObject("type").put("const", "Routes");
    envelopeProps
        .putObject("basePath")
        .put("type", "string")
        .put(
            "description",
            "The mount this file's routes belong to, for a route file that is not listed by a `type: UI` mount (a class-declared @UI(\"/shop\") mount): its routes are authored relative to it. Optional; default the root mount.");
    envelopeProps.set("routes", list);
    envelope.putArray("required").add("routes");

    var root = MAPPER.createObjectNode();
    root.put("$schema", "http://json-schema.org/draft-07/schema#");
    root.put("$id", "https://mateu.io/uidl/routes-schema.json");
    root.put("version", SCHEMA_VERSION);
    root.put("title", "Mateu route registry");
    root.put(
        "description",
        "JSON Schema for a mount's route file — a pure routing table binding each URL to a"
            + " definition, a view model and its parameters. Routes are relative to the mount."
            + " GENERATED from RouteEntry by UidlSchemaGenerator — do not edit by hand.");
    var oneOf = root.putArray("oneOf");
    oneOf.add(envelope);
    oneOf.add(list);
    var defsNode = root.putObject("$defs");
    generator.defs.forEach(defsNode::set);
    return root;
  }

  /**
   * The schema of the authored REST source catalogue ({@code specs/ui/sources.yaml}), derived from
   * {@link io.mateu.uidl.data.RestSourceEntry} the same way as the route registry — so the file
   * that names the endpoints the UI consumes gets the same editor validation and completion as the
   * definitions that reference them.
   *
   * <p>Both shapes the loader accepts are described: a {@code sources:} envelope and a bare list.
   */
  public static ObjectNode generateSources() {
    var generator = new UidlSchemaGenerator();
    generator.defineValueRecord(io.mateu.uidl.data.RestSourceEntry.class);

    var entryRef = MAPPER.createObjectNode().put("$ref", "#/$defs/RestSourceEntry");
    var list = MAPPER.createObjectNode().put("type", "array");
    list.set("items", entryRef);

    var envelope = MAPPER.createObjectNode();
    envelope.put("type", "object");
    var envelopeProps = envelope.putObject("properties");
    // The optional `type: Sources` discriminator, uniform with the mount (UI) and routes (Routes)
    // files so every specs/ui file can be told apart by its `type`. A bare list has no room for it.
    envelopeProps.putObject("type").put("const", "Sources");
    envelopeProps.set("sources", list);
    envelope.putArray("required").add("sources");

    var root = MAPPER.createObjectNode();
    root.put("$schema", "http://json-schema.org/draft-07/schema#");
    root.put("$id", "https://mateu.io/uidl/sources-schema.json");
    root.put("version", SCHEMA_VERSION);
    root.put("title", "Mateu REST source catalogue");
    root.put(
        "description",
        "JSON Schema for a mount's REST source catalogue — the endpoints the UI consumes, each named"
            + " once so any surface can reference it instead of repeating its URL. `provenance`"
            + " decides whether the derived API contract generates a server for it. GENERATED from"
            + " RestSourceEntry by UidlSchemaGenerator — do not edit by hand.");
    var oneOf = root.putArray("oneOf");
    oneOf.add(envelope);
    oneOf.add(list);
    var defsNode = root.putObject("$defs");
    generator.defs.forEach(defsNode::set);
    return root;
  }

  /**
   * The schema of the authored ACTION catalogue ({@code specs/ui/actions.yaml}, or any {@code type:
   * Actions} file), derived from the fluent {@link io.mateu.uidl.fluent.Action} record — the very
   * shape a page definition's {@code actions:} has, since a catalogue entry IS such an action.
   *
   * <p>Both shapes the loader accepts are described: an {@code actions:} envelope and a bare list.
   */
  public static ObjectNode generateActions() {
    var generator = new UidlSchemaGenerator();
    generator.defineValueRecord(io.mateu.uidl.fluent.Action.class);

    var list = MAPPER.createObjectNode().put("type", "array");
    list.putObject("items").put("$ref", "#/$defs/Action");

    var root = MAPPER.createObjectNode();
    root.put("$schema", "http://json-schema.org/draft-07/schema#");
    root.put("$id", "https://mateu.io/uidl/actions-schema.json");
    root.put("version", SCHEMA_VERSION);
    root.put("title", "Mateu action catalogue");
    root.put(
        "description",
        "JSON Schema for the app's action catalogue — named, client-runnable actions (flows with"
            + " `steps`, or a `restAction`) declared once and run by id from the shell menu or any"
            + " page; an owner's own action of the same id wins. GENERATED from the fluent Action"
            + " record by UidlSchemaGenerator — do not edit by hand.");
    var oneOf = root.putArray("oneOf");
    oneOf.add(actionsEnvelope(list));
    oneOf.add(list);
    var defsNode = root.putObject("$defs");
    generator.defs.forEach(defsNode::set);
    return root;
  }

  /** The {@code type: Actions} envelope (shared by the catalogue schema and the unified one). */
  private static ObjectNode actionsEnvelope(ObjectNode actionList) {
    var envelope = MAPPER.createObjectNode().put("type", "object");
    var props = envelope.putObject("properties");
    // The optional `type: Actions` discriminator, uniform with the other specs/ui files: it is
    // also what makes a file of ANY name under specs/ui a catalogue.
    props.putObject("type").put("const", "Actions");
    props.set("actions", actionList.deepCopy());
    ((ObjectNode) props.get("actions"))
        .put(
            "description",
            "Named client-runnable actions: each one a flow (`steps`) or a REST call"
                + " (`restAction`). Server logic stays an @Action method — an entry with neither is"
                + " ignored with a warning.");
    envelope.putArray("required").add("actions");
    // A page definition declares `actions:` too, beside its `layout:` — that file is a page, not a
    // catalogue, and without this the two branches both matched and the oneOf rejected the page.
    var notAPage = envelope.putObject("not").putArray("anyOf");
    notAPage.addObject().putArray("required").add("layout");
    notAPage.addObject().putArray("required").add("layoutDelta");
    return envelope;
  }

  /**
   * The schema of a MOUNT descriptor ({@code type: UI}) — the data-driven {@code @UI}: a base path
   * and the ordered route files that make up its registry. A separate, tiny schema so the mount
   * file gets the same editor validation and completion as the definitions it points at.
   */
  public static ObjectNode generateMount() {
    var root = MAPPER.createObjectNode();
    root.put("$schema", "http://json-schema.org/draft-07/schema#");
    root.put("$id", "https://mateu.io/uidl/mount-schema.json");
    root.put("version", SCHEMA_VERSION);
    root.put("title", "Mateu UI mount");
    root.put(
        "description",
        "JSON Schema for a `type: UI` mount descriptor — a UI served at a base path (the data-driven"
            + " @UI), listing the route files that make up its registry (merged, last wins)."
            + " GENERATED by UidlSchemaGenerator — do not edit by hand.");
    root.put("type", "object");
    var props = root.putObject("properties");
    props.putObject("type").put("const", "UI");
    props.putObject("basePath").put("type", "string");
    props
        .putObject("home")
        .put("type", "string")
        .put(
            "description",
            "A route of this mount (relative to it, as in routes.yaml) that is the mount's home"
                + " page: the mount root renders it when no route \"\" is authored, and an app shell"
                + " bound to \"\" without its own homeRoute lands on it.");
    var routes = props.putObject("routes");
    routes.put("type", "array");
    routes.putObject("items").put("type", "string");
    root.putArray("required").add("type");
    return root;
  }

  /**
   * The UNIFIED authoring schema for any {@code specs/ui/**} file: a {@code oneOf} of the four file
   * kinds, discriminated by {@code type}. Editors (e.g. the IntelliJ plugin) map every {@code
   * specs/ui} YAML to this one schema, and the {@code type} field selects the branch:
   *
   * <ul>
   *   <li>{@code type: UI} — a mount descriptor.
   *   <li>{@code type: Routes} (or a {@code routes:} envelope / bare list) — a route file.
   *   <li>{@code type: AppShell} or any other component — an app shell / page definition (a
   *       component tree; {@code AppShell} is itself a component).
   * </ul>
   *
   * Combines the component catalog ({@link #generate()}) with the {@code RouteEntry} def and the
   * mount/routes envelopes, so it carries every {@code $def} it references.
   */
  public static ObjectNode generateSpecs() {
    var root = generate(); // all component $defs + the Component union, oneOf: [Component]
    var defs = (ObjectNode) root.get("$defs");

    // Add RouteEntry (and anything it nests) to the shared $defs.
    var routeGen = new UidlSchemaGenerator();
    routeGen.defineValueRecord(io.mateu.uidl.data.RouteEntry.class);
    // `layout` is the layout-file key, not the record's `definition` — same as generateRoutes().
    var specsRouteEntryProps = (ObjectNode) routeGen.defs.get("RouteEntry").get("properties");
    specsRouteEntryProps
        .putObject("layout")
        .put("type", "string")
        .put(
            "description",
            "The UI definition (layout) this route renders. Omit it when the view model supplies its own tree.");
    specsRouteEntryProps.remove("definition");
    describeDisplay(specsRouteEntryProps);
    describeLevel(specsRouteEntryProps);
    routeGen.defs.forEach(defs::set);

    var entryList = MAPPER.createObjectNode().put("type", "array");
    entryList.putObject("items").put("$ref", "#/$defs/RouteEntry");

    var mount = MAPPER.createObjectNode().put("type", "object");
    var mountProps = mount.putObject("properties");
    mountProps.putObject("type").put("const", "UI");
    mountProps.putObject("basePath").put("type", "string");
    mountProps
        .putObject("home")
        .put("type", "string")
        .put(
            "description",
            "A route of this mount (relative to it, as in routes.yaml) that is the mount's home"
                + " page: the mount root renders it when no route \"\" is authored, and an app shell"
                + " bound to \"\" without its own homeRoute lands on it.");
    mountProps.putObject("routes").put("type", "array").putObject("items").put("type", "string");
    mount.putArray("required").add("type");

    var routesEnvelope = MAPPER.createObjectNode().put("type", "object");
    var routesProps = routesEnvelope.putObject("properties");
    routesProps.putObject("type").put("const", "Routes");
    routesProps
        .putObject("basePath")
        .put("type", "string")
        .put(
            "description",
            "The mount this file's routes belong to, for a route file that is not listed by a `type: UI` mount (a class-declared @UI(\"/shop\") mount): its routes are authored relative to it. Optional; default the root mount.");
    routesProps.set("routes", entryList);
    routesEnvelope.putArray("required").add("routes");

    // Add RestSourceEntry (and anything it nests) to the shared $defs, for the catalogue branch.
    var sourceGen = new UidlSchemaGenerator();
    sourceGen.defineValueRecord(io.mateu.uidl.data.RestSourceEntry.class);
    sourceGen.defs.forEach(defs::set);

    var sourceList = MAPPER.createObjectNode().put("type", "array");
    sourceList.putObject("items").put("$ref", "#/$defs/RestSourceEntry");

    var sourcesEnvelope = MAPPER.createObjectNode().put("type", "object");
    var sourcesProps = sourcesEnvelope.putObject("properties");
    sourcesProps.putObject("type").put("const", "Sources");
    sourcesProps.set("sources", sourceList);
    sourcesEnvelope.putArray("required").add("sources");

    // Add Action (and RestAction, RestDataSource… under it) to the shared $defs. A definition may
    // declare `actions:` beside its layout, which is what lets a page with NO view model call a
    // REST
    // endpoint: the client runs an action's `restAction` without a round trip, and this is where a
    // classless page says it has one.
    var actionGen = new UidlSchemaGenerator();
    actionGen.defineValueRecord(io.mateu.uidl.fluent.Action.class);
    actionGen.defineValueRecord(io.mateu.uidl.data.Access.class);
    // `access:` on a declared action: not advertised to a caller who does not satisfy it, buttons
    // naming it disabled, and refused (403) if it reaches the server anyway. Read off the tree by
    // YamlAccess, not a record component — added here like the components' overlay.
    ((ObjectNode) actionGen.defs.get("Action").get("properties"))
        .set(
            "access",
            accessRef(
                "Who may run this action: not advertised to a caller whose token does not satisfy"
                    + " it, buttons naming it are disabled, and a call that reaches the server"
                    + " anyway answers 403."));
    actionGen.defs.forEach(defs::set);

    var actionList = MAPPER.createObjectNode().put("type", "array");
    actionList.putObject("items").put("$ref", "#/$defs/Action");

    // The Trigger polymorphic family, so a definition may declare `triggers:` beside `actions:`:
    // a classless page can fire an action on load / on a custom event / on a value change, without
    // a click. TriggerMapper already maps every Trigger record a TriggersSupplier yields.
    var triggerGen = new UidlSchemaGenerator();
    triggerGen.definePolymorphic(io.mateu.uidl.fluent.Trigger.class);
    triggerGen.defs.forEach(defs::set);

    var triggerList = MAPPER.createObjectNode().put("type", "array");
    triggerList.putObject("items").put("$ref", "#/$defs/Trigger");

    // A page definition IS a component, and may carry three keys of its own beside it. `allOf`
    // rather than extra properties on the component: the component branch is a oneOf over 116
    // shapes, and naming the extras separately keeps them out of every one of them.
    var pageDefinition = MAPPER.createObjectNode();
    var pageAllOf = pageDefinition.putArray("allOf");
    pageAllOf.addObject().put("$ref", "#/$defs/Component");
    var pageExtras = pageAllOf.addObject().put("type", "object");
    var pageProps = pageExtras.putObject("properties");
    pageProps
        .putObject("viewModel")
        .put("type", "string")
        .put(
            "description",
            "Fully-qualified class of the view model this definition binds to. Omit it on a definition shared by several"
                + " routes — naming one means it can only ever serve that class. The route entry's"
                + " `viewModel` is the place for the binding.");
    pageProps.set("actions", actionList);
    ((ObjectNode) pageProps.get("actions"))
        .put(
            "description",
            "Actions this page exposes. An action carrying a `restAction` is run by the CLIENT"
                + " against the declared endpoint — no view model and no server round trip — so a"
                + " Button naming its id can create, update or delete a record.");
    pageProps.set("triggers", triggerList);
    ((ObjectNode) pageProps.get("triggers"))
        .put(
            "description",
            "Triggers this page fires without a click: on load, on a custom event or on a value"
                + " change. Each entry is discriminated by `type` (OnLoadTrigger,"
                + " OnCustomEventTrigger, OnValueChangeTrigger …) and names the action it runs.");
    var pageTypeProp = pageProps.putObject("pageType").put("type", "string");
    var pageTypes = pageTypeProp.putArray("enum");
    for (var pageType : io.mateu.uidl.annotations.PageType.values()) {
      pageTypes.add(pageType.name().toLowerCase());
    }
    pageTypeProp.put(
        "description",
        "The page's coarse template type (the YAML twin of @PageTemplate): landing, collection,"
            + " detail, form, process or dashboard. Declared, it wins over the type inferred from"
            + " the content; it drives the page's default width. Omit it to keep the inference.");

    // `type: Translations` — one locale's message catalogue (also the convention
    // specs/ui/translations/<locale>.yaml, where `type` and `locale` may be omitted). Hand-built:
    // `messages` is a free tree of keys (nested maps flattened with dots), not a record.
    var translations = MAPPER.createObjectNode().put("type", "object");
    var translationsProps = translations.putObject("properties");
    translationsProps.putObject("type").put("const", "Translations");
    translationsProps
        .putObject("locale")
        .put("type", "string")
        .put(
            "description",
            "BCP 47 tag (es, en-GB). Optional under specs/ui/translations/, where the file name is"
                + " the locale.");
    var messages =
        translationsProps
            .putObject("messages")
            .put("type", "object")
            .put(
                "description",
                "Key → text, nested maps flattened with dots: `orders: {title: Pedidos}` is"
                    + " ${i18n.orders.title}.");
    messages
        .putObject("additionalProperties")
        .putArray("type")
        .add("string")
        .add("object")
        .add("number")
        .add("boolean");
    translations.putArray("required").add("messages");

    // `type: Environment` — per-source overrides of the REST catalogue for one deployment.
    var envGen = new UidlSchemaGenerator();
    envGen.defineValueRecord(io.mateu.uidl.data.Environment.SourceOverride.class);
    envGen.defs.forEach(defs::set);
    var environment = MAPPER.createObjectNode().put("type", "object");
    var environmentProps = environment.putObject("properties");
    environmentProps.putObject("type").put("const", "Environment");
    environmentProps
        .putObject("name")
        .put("type", "string")
        .put(
            "description",
            "The environment's name, activated with -Dmateu.environment / MATEU_ENVIRONMENT (or the"
                + " bundle goal's `environment`). Optional under specs/ui/environments/, where the"
                + " file name is the name.");
    environmentProps
        .putObject("sources")
        .put("type", "object")
        .put(
            "description",
            "Source name → what this environment changes about it (baseUrl, url, headers, proxy)."
                + " Never put a secret here: use ${secret.X}, resolved by the server-side proxy"
                + " from MATEU_SECRET_X.")
        .putObject("additionalProperties")
        .put("$ref", "#/$defs/SourceOverride");
    environment.putArray("required").add("sources");

    // The field type catalogue (types.yaml): FieldTypeEntry (and anything it nests) into $defs.
    var typesGen = new UidlSchemaGenerator();
    typesGen.defineValueRecord(io.mateu.uidl.data.FieldTypeEntry.class);
    typesGen.defs.forEach(defs::putIfAbsent);
    var typeList = MAPPER.createObjectNode().put("type", "array");
    typeList.putObject("items").put("$ref", "#/$defs/FieldTypeEntry");

    // A route's `data:`/`appData:` is usually just the NAME of a sources.yaml entry (RouteRegistry
    // reads a string as RestDataSource.ref); the record says RestDataSource, so the reflected
    // schema
    // rejected the documented shorthand `data: swapi-person` in every editor.
    allowSourceShorthand((ObjectNode) defs.get("RouteEntry").get("properties"));

    // A page definition in its ENVELOPE form: `layout:` (or `layoutDelta:`) beside the page's own
    // keys, no `type` at the root — the shape routes.yaml entries point at and the New › Page
    // wizards' definition files use. YamlUidlLoader.layoutOf reads `layout` when present, so
    // without
    // this branch every such file was flagged as invalid.
    var pageEnvelope = MAPPER.createObjectNode().put("type", "object");
    pageEnvelope.put(
        "description",
        "A page definition as an envelope: the component tree under `layout:` (or a `layoutDelta:`"
            + " over the inferred layout) beside the page's own keys.");
    var envelopeProps = pageEnvelope.putObject("properties");
    envelopeProps
        .putObject("layout")
        .put("$ref", "#/$defs/Component")
        .put("description", "The page's component tree.");
    var deltaGen = new UidlSchemaGenerator();
    deltaGen.defineValueRecord(io.mateu.uidl.data.LayoutDelta.class);
    deltaGen.defineValueRecord(io.mateu.uidl.data.LayoutDelta.FieldOverride.class);
    deltaGen.defs.forEach(defs::putIfAbsent);
    if (defs.get("LayoutDelta") instanceof ObjectNode deltaDef
        && deltaDef.get("properties") instanceof ObjectNode deltaProps) {
      deltaProps
          .putObject("overrides")
          .put("type", "object")
          .put("description", "Field id → what a human changed about it.")
          .putObject("additionalProperties")
          .put("$ref", "#/$defs/FieldOverride");
    }
    envelopeProps
        .putObject("layoutDelta")
        .put("$ref", "#/$defs/LayoutDelta")
        .put(
            "description",
            "What a human changed about the INFERRED layout (field order, hidden fields, per-field"
                + " label/colspan/section), anchored to field ids — the alternative to `layout:`.");
    pageProps
        .fields()
        .forEachRemaining(e -> envelopeProps.set(e.getKey(), e.getValue().deepCopy()));
    var envelopeRequired = pageEnvelope.putArray("anyOf");
    envelopeRequired.addObject().putArray("required").add("layout");
    envelopeRequired.addObject().putArray("required").add("layoutDelta");
    pageEnvelope.putObject("not").putArray("required").add("type");

    // A partial standing for SEVERAL components (specs/ui/partials/<name>.yaml): a `content:` list
    // and nothing else (PartialRegistry splices it into the parent). A single-component partial is
    // just that component, already covered by the component branch.
    var partialEnvelope = MAPPER.createObjectNode().put("type", "object");
    partialEnvelope.put(
        "description",
        "A partial (specs/ui/partials/) standing for several components, spliced where a"
            + " `type: Partial` names it.");
    partialEnvelope
        .putObject("properties")
        .putObject("content")
        .put("type", "array")
        .putObject("items")
        .put("$ref", "#/$defs/Component");
    partialEnvelope.putArray("required").add("content");
    partialEnvelope.putObject("not").putArray("required").add("type");

    // The business component catalogue (specs/ui/components.yaml): a `components:` envelope of
    // {name, component} (ComponentRegistry.authoredFrom; it ignores `type`, so Components is
    // optional).
    var components = MAPPER.createObjectNode().put("type", "object");
    components.put(
        "description",
        "The business component catalogue (specs/ui/components.yaml): named, bound compositions a"
            + " `type: ComponentRef` names.");
    // No `type` discriminator: the loader reads only the conventional file, by its `components:`
    // envelope (like a partial's `content:`), so there is no New-file kind keyed by a type.
    var componentsProps = components.putObject("properties");
    var componentEntry =
        componentsProps.putObject("components").put("type", "array").putObject("items");
    componentEntry.put("type", "object");
    var componentEntryProps = componentEntry.putObject("properties");
    componentEntryProps.putObject("name").put("type", "string");
    componentEntryProps.putObject("component").put("$ref", "#/$defs/Component");
    componentEntry.putArray("required").add("name").add("component");
    components.putArray("required").add("components");

    var oneOf = MAPPER.createArrayNode();
    oneOf.add(mount);
    oneOf.add(routesEnvelope);
    oneOf.add(entryList.deepCopy()); // a bare list of route entries
    oneOf.add(sourcesEnvelope);
    oneOf.add(actionsEnvelope(actionList)); // the action catalogue
    oneOf.add(translations);
    oneOf.add(environment);
    oneOf.add(typesEnvelope(typeList));
    oneOf.add(projectDescriptor(defs));
    oneOf.add(offlineManifest(defs)); // the app's offline manifest (specs/ui/offline.yaml)
    oneOf.add(pageDefinition); // app shell / page
    oneOf.add(pageEnvelope); // a page as `layout:` / `layoutDelta:` + its own keys
    oneOf.add(partialEnvelope); // a multi-component partial
    oneOf.add(components); // the business component catalogue
    root.set("oneOf", oneOf);

    root.put("$id", "https://mateu.io/uidl/specs-schema.json");
    root.put("version", SCHEMA_VERSION);
    root.put("title", "Mateu specs/ui authoring schema");
    root.put(
        "description",
        "Unified JSON Schema for every file under specs/ui/: a `type: UI` mount, a `type: Routes`"
            + " route file, a `type: Sources` REST source catalogue, a `type: Actions` action"
            + " catalogue, a `type: Translations` message catalogue, a `type: Environment` source"
            + " overlay, a `type: Types` field type catalogue, the `type: Project` project"
            + " descriptor (specs/ui/project.yaml), a `type: Offline` offline manifest"
            + " (specs/ui/offline.yaml), or a component definition"
            + " (`type: AppShell` app shell / a page — bare, or as a `layout:`/`layoutDelta:`"
            + " envelope), a multi-component partial (`content:`) or the business component"
            + " catalogue (`components:`). The `type` field selects the branch."
            + " GENERATED by UidlSchemaGenerator — do not edit by hand.");
    return root;
  }

  /**
   * A route's {@code data}/{@code appData} accept the NAME of a source catalogue entry as well as
   * the full descriptor (RouteRegistry reads a string as {@code RestDataSource.ref}).
   */
  private static void allowSourceShorthand(ObjectNode routeEntryProps) {
    for (var key : List.of("data", "appData")) {
      if (routeEntryProps.get(key) instanceof ObjectNode declared) {
        var either = MAPPER.createObjectNode();
        var anyOf = either.putArray("anyOf");
        anyOf
            .addObject()
            .put("type", "string")
            .put("description", "The name of a sources.yaml entry.");
        anyOf.add(declared.deepCopy());
        routeEntryProps.set(key, either);
      }
    }
  }

  /**
   * The {@code type: Project} branch: the project descriptor ({@code specs/ui/project.yaml}), one
   * per project, derived from {@link io.mateu.uidl.data.ProjectSettings} so a new setting reaches
   * the schema the moment the record grows. {@code type} is REQUIRED here (unlike the route and
   * source envelopes) — the descriptor has no other key that could tell it apart.
   */
  private static ObjectNode projectDescriptor(ObjectNode defs) {
    var projectGen = new UidlSchemaGenerator();
    projectGen.defineValueRecord(io.mateu.uidl.data.ProjectSettings.class);
    var record = projectGen.defs.remove("ProjectSettings");
    projectGen.defs.forEach(defs::set); // ProjectRenderer
    var project = MAPPER.createObjectNode().put("type", "object");
    project.put(
        "description",
        "The project descriptor (specs/ui/project.yaml): settings true of the whole project, not"
            + " of one mount or page. One per project; absent means the defaults.");
    var props = project.putObject("properties");
    props.putObject("type").put("const", io.mateu.uidl.data.ProjectSettings.TYPE);
    if (record != null && record.get("properties") instanceof ObjectNode recordProps) {
      recordProps.fields().forEachRemaining(e -> props.set(e.getKey(), e.getValue()));
    }
    if (props.get("renderer") instanceof ObjectNode renderer) {
      renderer.put(
          "description",
          "The renderer the project paints with: `vaadin` (io.mateu:mateu-vaadin, the default) or"
              + " `redwood` (io.mateu:mateu-redwood). The visual editor's canvas and Play open in it and"
              + " the static bundle ships it; a served app's renderer is still its Maven"
              + " dependency, and the server warns at startup when the two disagree.");
    }
    project.putArray("required").add("type");
    return project;
  }

  /**
   * The {@code type: Offline} branch: an app's offline manifest ({@code specs/ui/offline.yaml}),
   * derived from {@link io.mateu.uidl.offline.OfflineManifest}. The enums are spelled as the wire
   * spells them (lower camel case: {@code down}, {@code wifiOnly}, {@code serverWins}); the reader
   * also takes the Java names. {@code type} is required, like the project descriptor's.
   */
  private static ObjectNode offlineManifest(ObjectNode defs) {
    var gen = new UidlSchemaGenerator();
    gen.defineValueRecord(io.mateu.uidl.offline.OfflineManifest.class);
    var record = (ObjectNode) renamed(gen.defs.remove("OfflineManifest"));
    gen.defs.forEach(
        (rawName, rawNode) -> {
          // the manifest's own parts get qualified names: "Dataset" alone says too little
          var name =
              rawName.equals("Dataset") || rawName.equals("Screen")
                  ? "OfflineManifest" + rawName
                  : rawName;
          var node = renamed(rawNode);
          if (node instanceof ObjectNode object && object.get("enum") instanceof ArrayNode values) {
            var wire = MAPPER.createArrayNode();
            values.forEach(v -> wire.add(lowerCamel(v.asText())));
            object.set("enum", wire);
          }
          defs.set(name, node);
        });
    var manifest = MAPPER.createObjectNode().put("type", "object");
    manifest.put(
        "description",
        "An app's offline manifest (specs/ui/offline.yaml): the datasets its devices download and"
            + " upload, and the screens that keep working on them without connection. Wins over"
            + " the app class's OfflineManifestSupplier and the @OfflineDataset/@Offline"
            + " annotations. Experimental.");
    var props = manifest.putObject("properties");
    props.putObject("type").put("const", io.mateu.uidl.offline.OfflineManifest.TYPE);
    if (record != null && record.get("properties") instanceof ObjectNode recordProps) {
      recordProps.fields().forEachRemaining(e -> props.set(e.getKey(), e.getValue()));
    }
    manifest.putArray("required").add("type");
    return manifest;
  }

  private static com.fasterxml.jackson.databind.JsonNode renamed(
      com.fasterxml.jackson.databind.JsonNode node) {
    if (node == null) {
      return null;
    }
    try {
      var text =
          MAPPER
              .writeValueAsString(node)
              .replace("\"#/$defs/Dataset\"", "\"#/$defs/OfflineManifestDataset\"")
              .replace("\"#/$defs/Screen\"", "\"#/$defs/OfflineManifestScreen\"");
      return MAPPER.readTree(text);
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  private static String lowerCamel(String constant) {
    var parts = constant.toLowerCase().split("_");
    var out = new StringBuilder(parts[0]);
    for (int i = 1; i < parts.length; i++) {
      out.append(Character.toUpperCase(parts[i].charAt(0))).append(parts[i].substring(1));
    }
    return out.toString();
  }

  /** Properties every component carries that say nothing about what the component is. */
  private static final Set<String> COMMON_KEYS =
      Set.of(
          "type",
          "note",
          "load",
          "eyesOnly",
          "readOnlyUnless",
          "disabledUnless",
          "style",
          "cssClasses");

  /** Enums with at most this many values are spelled out in an attribute's type. */
  private static final int SPELLED_OUT_ENUM = 12;

  /**
   * The component CATALOGUE ({@code uidl-catalog.json}): every authorable component type with its
   * one-line description and its main attributes — the agent-sized index of the schema the MCP
   * authoring tools ({@code mateu_list_components}, the {@code mateu://catalog} resource) serve.
   * Derived from {@link #generateSpecs()}, so it can never list a component the schema does not
   * know or miss one it does; checked in and pinned like the schemas, and shipped verbatim by the
   * Java, .NET and Python backends and the MCP sidecar, so the four serve the same bytes.
   */
  public static ObjectNode generateCatalog() {
    var specs = generateSpecs();
    var defs = specs.get("$defs");
    var root = MAPPER.createObjectNode();
    root.put("version", SCHEMA_VERSION);
    root.put(
        "description",
        "The Mateu component catalogue: every component type a YAML definition can use, with a"
            + " one-line description and its main attributes (the common style, cssClasses, note,"
            + " load and access keys are left out). The full schema of a type is its $def in"
            + " specs-schema.json. GENERATED by UidlSchemaGenerator — do not edit by hand.");
    var components = root.putArray("components");
    for (var ref : defs.get("Component").get("oneOf")) {
      var name = ref.get("$ref").asText().substring("#/$defs/".length());
      var def = defs.get(name);
      var entry = components.addObject();
      entry.put("type", name);
      entry.put("description", def.path("description").asText(""));
      var required = new java.util.HashSet<String>();
      def.path("required").forEach(r -> required.add(r.asText()));
      var attributes = entry.putArray("attributes");
      var fields = def.path("properties").fields();
      while (fields.hasNext()) {
        var property = fields.next();
        if (COMMON_KEYS.contains(property.getKey())) {
          continue;
        }
        var attribute = attributes.addObject();
        attribute.put("name", property.getKey());
        attribute.put("type", typeSummary(property.getValue(), defs));
        if (required.contains(property.getKey())) {
          attribute.put("required", true);
        }
        if (property.getValue().hasNonNull("description")) {
          attribute.put("description", property.getValue().get("description").asText());
        }
      }
    }
    var families = root.putObject("families");
    new TreeMap<String, com.fasterxml.jackson.databind.JsonNode>(
            java.util.stream.StreamSupport.stream(
                    java.util.Spliterators.spliteratorUnknownSize(defs.fields(), 0), false)
                .filter(e -> !"Component".equals(e.getKey()) && e.getValue().has("oneOf"))
                .collect(java.util.stream.Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue)))
        .forEach(
            (family, def) -> {
              var members = families.putArray(family);
              def.get("oneOf")
                  .forEach(
                      member ->
                          members.add(member.get("$ref").asText().substring("#/$defs/".length())));
            });
    return root;
  }

  /** A short, human-readable type of one property: {@code string}, {@code list of Component}… */
  static String typeSummary(
      com.fasterxml.jackson.databind.JsonNode schema,
      com.fasterxml.jackson.databind.JsonNode defs) {
    if (schema.has("$ref")) {
      var name = schema.get("$ref").asText().substring("#/$defs/".length());
      var def = defs.path(name);
      if (def.has("enum") && def.get("enum").size() <= SPELLED_OUT_ENUM) {
        var values = new ArrayList<String>();
        def.get("enum").forEach(v -> values.add(v.asText()));
        return String.join(" | ", values);
      }
      return name;
    }
    if (schema.has("enum") && schema.get("enum").size() <= SPELLED_OUT_ENUM) {
      var values = new ArrayList<String>();
      schema.get("enum").forEach(v -> values.add(v.asText()));
      return String.join(" | ", values);
    }
    var type = schema.get("type");
    if (type == null) {
      return "any";
    }
    if (type.isArray()) {
      var names = new ArrayList<String>();
      type.forEach(t -> names.add(t.asText()));
      return String.join(" | ", names);
    }
    if ("array".equals(type.asText())) {
      var items = schema.get("items");
      return "list of " + (items == null ? "any" : typeSummary(items, defs));
    }
    return type.asText();
  }

  /**
   * Writes the schema to disk. Used by the schema test when run with {@code -Duidl.schema.write}.
   */
  public static void write(Path target) {
    write(target, generate());
  }

  static void write(Path target, ObjectNode schema) {
    try {
      Files.writeString(
          target, MAPPER.writerWithDefaultPrettyPrinter().writeValueAsString(schema) + "\n");
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }
}
