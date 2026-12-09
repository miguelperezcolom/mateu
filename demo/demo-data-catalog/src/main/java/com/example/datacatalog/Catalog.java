package com.example.datacatalog;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/** In-memory sample data: a folder tree and the data extensions that live in its folders. */
public final class Catalog {

  /** The languages descriptions are written in, the main one first (also {@code mateu.languages}). */
  public static final List<String> LANGUAGES = List.of("en", "es", "fr");

  public record Folder(String id, String name, String parentId) {}

  /** A data extension; its description is written in several languages (language → text). */
  public record DataExtension(
      String id,
      String name,
      String externalKey,
      Map<String, String> description,
      LocalDateTime lastModified,
      int fieldCount,
      long recordCount,
      String folderId) {

    public DataExtension movedTo(String folder) {
      return new DataExtension(
          id, name, externalKey, description, LocalDateTime.now(), fieldCount, recordCount, folder);
    }
  }

  /** What an automation's last run ended in. */
  public enum RunStatus {
    Completed,
    Running,
    Error,
    Paused,
    NeverRun
  }

  /** An automation: a chain of steps (activities) that runs on a schedule. */
  public record Automation(
      String id,
      String name,
      String description,
      List<String> steps,
      LocalDateTime lastRun,
      RunStatus status,
      String folderId) {}

  /** A column of a data extension. */
  public record Attribute(
      String id, String name, String defaultValue, int length, boolean nullable, boolean primaryKey) {}

  /** The editable properties of a data extension. */
  public record Settings(
      LocalDateTime created, boolean usedForSending, boolean usedForTesting, String retention) {}

  private static final Map<String, List<Attribute>> ATTRIBUTES = new ConcurrentHashMap<>();
  private static final Map<String, Settings> SETTINGS = new ConcurrentHashMap<>();

  private static final List<String> SAMPLE_COLUMNS =
      List.of(
          "EmailHashed", "ContactKey", "Email", "FirstName", "LastName", "Country", "Language",
          "BirthDate", "LoyaltyTier", "LastBookingDate", "Hotel", "Nights", "Channel", "OptIn");

  /** The attributes of a data extension (made up the first time from its field count). */
  public static List<Attribute> attributes(String extensionId) {
    return ATTRIBUTES.computeIfAbsent(
        extensionId,
        id -> {
          var n = extension(id).map(DataExtension::fieldCount).orElse(1);
          var list = new ArrayList<Attribute>();
          for (int i = 0; i < Math.max(1, Math.min(n, SAMPLE_COLUMNS.size())); i++) {
            var name = SAMPLE_COLUMNS.get(i);
            list.add(
                new Attribute(
                    "at" + SEQ.incrementAndGet(),
                    name,
                    "",
                    name.endsWith("Date") ? 0 : name.equals("Nights") ? 0 : 250,
                    i > 1,
                    i == 0));
          }
          return java.util.Collections.synchronizedList(list);
        });
  }

  public static Settings settings(String extensionId) {
    return SETTINGS.computeIfAbsent(
        extensionId,
        id ->
            new Settings(
                extension(id).map(e -> e.lastModified().minusDays(7)).orElse(LocalDateTime.now()),
                false,
                false,
                "Turned Off"));
  }

  public static void saveSettings(String extensionId, Settings settings) {
    SETTINGS.put(extensionId, settings);
  }

  /** A SQL query activity (or any other activity: the type is its folder's root). */
  public record Query(
      String id,
      String name,
      String externalKey,
      String target,
      String updateType,
      LocalDateTime created,
      LocalDateTime modified,
      String folderId) {}

  /** One activity placed on a step of an automation's workflow. */
  public record Activity(String id, String type, String name) {}

  /** A step of a workflow: its activities run in parallel, steps run in order. */
  public record Step(String id, String description, List<Activity> activities) {}

  private static final Map<String, Query> QUERIES = new ConcurrentHashMap<>();
  private static final Map<String, List<Step>> WORKFLOWS = new ConcurrentHashMap<>();

  public static List<Query> queriesIn(String folderId) {
    return QUERIES.values().stream().filter(q -> q.folderId().equals(folderId)).toList();
  }

  public static Optional<Automation> automation(String id) {
    return Optional.ofNullable(id).map(AUTOMATIONS::get);
  }

  /** The workflow of an automation (made up from its step list the first time). */
  public static List<Step> workflow(String automationId) {
    return WORKFLOWS.computeIfAbsent(
        automationId,
        id -> {
          var a = AUTOMATIONS.get(id);
          var steps = new ArrayList<Step>();
          var descriptions = List.of(
              "Load the file into the staging table", "Move the data to the data extension",
              "Identify loyalty members", "Identify B2C customers");
          for (int i = 0; i < a.steps().size(); i++) {
            var type = a.steps().get(i);
            var acts = new ArrayList<Activity>();
            acts.add(new Activity("ac" + SEQ.incrementAndGet(), type, a.name().replace("AUT_", "QA_") + "_" + (i + 1)));
            steps.add(new Step("st" + SEQ.incrementAndGet(), descriptions.get(i % descriptions.size()), acts));
          }
          return java.util.Collections.synchronizedList(steps);
        });
  }

  private static final Map<String, Automation> AUTOMATIONS = new ConcurrentHashMap<>();

  private static final Map<String, Folder> FOLDERS = new ConcurrentHashMap<>();
  private static final Map<String, DataExtension> EXTENSIONS = new ConcurrentHashMap<>();
  private static final AtomicInteger SEQ = new AtomicInteger(100);

  static {
    folder("root", "Data Extensions", null);
    folder("audiences", "Audiences", "root");
    folder("query-results", "Query Results", "root");
    folder("model", "Company Folder Structure", "root");
    folder("datamodel", "00 Data Model", "model");
    folder("warehouse", "01 Warehouse Tables", "datamodel");
    folder("crm", "02 CRM Tables", "datamodel");
    folder("exclusions", "03 Exclusion Lists", "datamodel");
    folder("auxiliary", "04 Auxiliary Tables", "datamodel");
    folder("analytics", "05 Web Analytics", "datamodel");
    folder("feeds", "06 Product Feeds", "datamodel");
    folder("consents", "07 Consents", "datamodel");
    folder("audit", "08 Audit", "datamodel");
    folder("b2c", "01 B2C", "model");
    folder("loyalty", "02 Loyalty Club", "model");
    folder("reports", "03 Reports", "model");
    folder("history", "04 History", "model");

    folder("auto-root", "All Automations", null);
    folder("my-automations", "My Automations", "auto-root");
    folder("a-delete", "00 Delete Warehouse Data", "my-automations");
    folder("a-tracking", "01 Send Tracking Reports", "my-automations");
    folder("a-model", "02 Data Model", "my-automations");
    folder("a-export", "Export Customer Status", "a-model");
    folder("a-imports", "Import Files from Warehouse", "a-model");
    folder("a-preprod", "Preprod", "a-imports");
    folder("a-prod", "Prod", "a-imports");
    folder("a-b2c", "03 B2C", "my-automations");
    folder("a-loyalty", "04 Loyalty Club", "my-automations");
    folder("a-sftp", "05 SFTP Transfers", "my-automations");
    folder("a-history", "06 History", "my-automations");
    folder("a-campaigns", "07 Commercial Campaigns", "my-automations");
    folder("a-aux", "08 Auxiliary", "my-automations");

    auto("AUT_ImportData_Bookings", "Daily bookings from the warehouse", 2, "2026-12-01T13:47", RunStatus.Completed);
    auto("AUT_ImportData_Users", "Registered users", 2, "2026-12-01T13:54", RunStatus.Completed);
    auto("AUT_ImportData_WebEvents", "Web analytics events", 2, "2026-12-01T13:29", RunStatus.Completed);
    auto("AUT_ImportData_CrmContacts", "Contacts from the CRM", 2, "2026-12-01T13:10", RunStatus.Completed);
    auto("AUT_ImportData_EmailList", "Newsletter subscribers", 2, "2026-12-01T10:12", RunStatus.Completed);
    auto("AUT_ImportData_Catalogue", "Hotel catalogue", 2, "2026-12-01T04:23", RunStatus.Completed);
    auto("AUT_ImportData_Catalogue_Hotels", "Hotel catalogue, per hotel", 3, "2026-11-30T08:53", RunStatus.Running);
    auto("AUT_ImportData_AbandonedCarts", "Abandoned booking carts", 3, "2025-08-13T05:59", RunStatus.Paused);
    auto("AUT_ImportData_HotelFeed", "Product feed for ads", 2, "2024-06-07T08:52", RunStatus.Error);

    folder("act-root", "Activities", null);
    folder("act-email", "Send Email", "act-root");
    folder("act-copy", "Data Copy or Import", "act-root");
    folder("act-transfer", "File Transfer", "act-root");
    folder("act-extract", "Data Extract", "act-root");
    folder("act-sql", "SQL Query", "act-root");
    folder("q-query", "Query", "act-sql");
    folder("q-reviews", "98 Automation Reviews", "q-query");
    folder("q-cart", "Cart 1h", "q-query");
    folder("q-saver", "QuerySaver", "q-query");
    folder("q-company", "Company Queries", "q-query");
    folder("q-warmup", "00 IP Warm-up", "q-company");
    folder("q-tracking", "01 Send Tracking", "q-company");
    folder("q-tables", "02 Table Creation", "q-company");
    folder("q-b2c", "03 B2C", "q-company");
    folder("q-loyalty", "04 Loyalty Club", "q-company");
    folder("q-campaigns", "07 Commercial Campaigns", "q-company");
    var regions = List.of("APAC", "EMEA", "AME", "USCA", "LATAM");
    var kinds = List.of("BlackFriday", "CyberWeek", "Hotel_BlackFriday", "Tracking", "ForceURL");
    var base = LocalDateTime.parse("2026-11-20T09:00");
    for (int i = 0; i < 48; i++) {
      var region = regions.get(i % regions.size());
      var kind = kinds.get(i % kinds.size());
      var b2c = i % 2 == 0 ? "B2C" : "RC";
      var id = "q" + SEQ.incrementAndGet();
      var name = "QA_" + kind + "_" + region + "_" + b2c;
      var key = java.util.UUID.nameUUIDFromBytes(name.concat(String.valueOf(i)).getBytes()).toString().toUpperCase();
      var created = base.plusHours(i * 7L);
      QUERIES.put(id, new Query(id, name, key, "DE_" + kind + "_" + region + "_" + b2c,
          i % 3 == 0 ? "Overwrite" : "Update", created, created.plusHours(i % 5),
          i % 4 == 0 ? "q-query" : "q-campaigns"));
    }

    ext("dw_customer_profile", "Customer master record", 44, 1_757_542, "warehouse", "2026-10-22T14:37");
    ext("dw_bookings", "Bookings, one row per stay", 25, 1_737_843, "warehouse", "2026-11-25T13:51");
    ext("dw_booking_abandon", "", 20, 0, "warehouse", "2025-02-07T14:37");
    ext("dw_campaign_answers", "", 4, 0, "warehouse", "2025-05-14T07:34");
    ext("dw_campaigns", "", 5, 0, "warehouse", "2025-07-07T12:48");
    ext("dw_cancellations", "", 92, 0, "warehouse", "2026-02-04T09:51");
    ext("dw_email_events", "", 2, 0, "warehouse", "2025-04-03T08:10");
    ext("dw_events", "Tracked web events", 28, 0, "warehouse", "2025-03-12T15:00");
    ext("dw_feedback", "", 25, 0, "warehouse", "2024-06-06T14:56");
    ext("invalid_emails_bookings", "", 2, 1_075, "warehouse", "2023-06-13T08:57");
    ext("test_abandon", "", 20, 803, "warehouse", "2025-02-07T14:41");
    ext("crm_contacts", "Contacts synced from the CRM", 31, 412_908, "crm", "2026-11-28T06:00");
    ext("crm_accounts", "", 18, 23_115, "crm", "2026-11-28T06:00");
    ext("global_suppression", "Never email these addresses", 3, 9_841, "exclusions", "2026-11-30T22:15");
    ext("country_codes", "ISO 3166 lookup", 4, 249, "auxiliary", "2024-01-10T10:00");
    ext("ga_sessions_daily", "", 37, 3_208_441, "analytics", "2026-11-30T03:12");
    ext("loyalty_members", "", 22, 188_004, "loyalty", "2026-11-29T18:40");
  }

  private static void auto(String name, String description, int steps, String lastRun, RunStatus status) {
    var id = "au" + SEQ.incrementAndGet();
    var activities = new ArrayList<String>(List.of("Import", "SQL Query"));
    if (steps > 2) {
      activities.add("Data Extract");
    }
    AUTOMATIONS.put(
        id,
        new Automation(
            id, name, description, activities, LocalDateTime.parse(lastRun), status, "a-prod"));
  }

  public static List<Automation> automationsIn(String folderId) {
    return AUTOMATIONS.values().stream().filter(a -> a.folderId().equals(folderId)).toList();
  }

  public static Collection<Automation> automations() {
    return AUTOMATIONS.values();
  }

  private static void folder(String id, String name, String parent) {
    FOLDERS.put(id, new Folder(id, name, parent));
  }

  private static void ext(
      String name, String description, int fields, long records, String folder, String modified) {
    var id = "de" + SEQ.incrementAndGet();
    EXTENSIONS.put(
        id,
        new DataExtension(
            id, name, name, Map.of("en", description), LocalDateTime.parse(modified), fields, records, folder));
  }

  public static Collection<Folder> folders() {
    return FOLDERS.values();
  }

  public static Optional<Folder> folder(String id) {
    return Optional.ofNullable(id).map(FOLDERS::get);
  }

  public static List<Folder> children(String parentId) {
    return FOLDERS.values().stream()
        .filter(f -> parentId.equals(f.parentId()))
        .sorted(java.util.Comparator.comparing(Folder::name))
        .toList();
  }

  /** The folder and its ancestors, root first. */
  public static List<Folder> path(String folderId) {
    var path = new ArrayList<Folder>();
    for (var f = folder(folderId).orElse(null); f != null; f = folder(f.parentId()).orElse(null)) {
      path.add(0, f);
    }
    return path;
  }

  public static List<DataExtension> in(String folderId) {
    return EXTENSIONS.values().stream().filter(e -> e.folderId().equals(folderId)).toList();
  }

  public static Optional<DataExtension> extension(String id) {
    return Optional.ofNullable(EXTENSIONS.get(id));
  }

  public static void save(DataExtension e) {
    EXTENSIONS.put(e.id(), e);
  }

  public static String newId() {
    return "de" + SEQ.incrementAndGet();
  }

  public static void move(Collection<String> ids, String folderId) {
    ids.forEach(id -> extension(id).ifPresent(e -> save(e.movedTo(folderId))));
  }

  public static void delete(Collection<String> ids) {
    ids.forEach(EXTENSIONS::remove);
  }

  private Catalog() {}
}
