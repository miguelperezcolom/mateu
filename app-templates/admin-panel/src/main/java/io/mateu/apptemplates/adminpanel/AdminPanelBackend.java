package io.mateu.apptemplates.adminpanel;

import io.mateu.apptemplates.adminpanel.apikeys.ApiKey;
import io.mateu.apptemplates.adminpanel.apikeys.ApiKey.KeyScope;
import io.mateu.apptemplates.adminpanel.apikeys.ApiKey.KeyStatus;
import io.mateu.apptemplates.adminpanel.flags.FeatureFlag;
import io.mateu.apptemplates.adminpanel.organization.Organization;
import io.mateu.apptemplates.common.CommonSampleData;
import io.mateu.apptemplates.common.backend.Backend;
import io.mateu.apptemplates.common.backend.BackendException;
import io.mateu.apptemplates.common.backend.http.HttpBackends;
import io.mateu.apptemplates.common.backend.memory.InMemoryResource;
import io.mateu.apptemplates.common.backend.memory.InMemoryViews;
import io.mateu.apptemplates.common.backend.memory.ItemAction;
import io.mateu.apptemplates.common.contract.AppTemplateContract;
import io.mateu.apptemplates.common.home.HomeView;
import io.mateu.apptemplates.common.home.SearchView;
import io.mateu.apptemplates.common.identity.User;
import io.mateu.apptemplates.common.notifications.Notification;
import io.mateu.apptemplates.common.notifications.Notification.Severity;
import io.mateu.apptemplates.common.settings.InMemorySettings.Definition;
import io.mateu.apptemplates.common.settings.Setting.ValueType;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Where the admin panel's data comes from: the backend at {@code app.backend.url} (any backend that
 * implements app-template.yaml), else the in-memory sample backend below — invented organization,
 * people, keys, flags, settings and notifications.
 */
@Configuration
public class AdminPanelBackend {

  static final List<String> PERMISSIONS =
      List.of("users:read", "users:write", "settings:read", "settings:write", "keys:read",
          "keys:write", "flags:read", "flags:write", "audit:read");

  @Bean
  public Backend backend(
      AppTemplateContract contract, Clock clock, @Value("${app.backend.url:}") String url) {
    if (url != null && !url.isBlank()) {
      return HttpBackends.create(contract, url, AdminPanelTypes.all());
    }
    return sample(contract, clock);
  }

  /** The in-memory backend with its invented data. */
  public static Backend sample(AppTemplateContract contract, Clock clock) {
    var common = new CommonSampleData(contract, clock, PERMISSIONS);
    var now = common.now();
    var audit = common.audit();

    // ── settings: four levels, the lowest wins ────────────────────────────────────────────
    common.settings(
            List.of(
                new Definition("sessionTimeout", "Sign out after (minutes idle)", "Security", ValueType.integer, List.of()),
                new Definition("twoStep", "Require two-step sign-in", "Security", ValueType.bool, List.of()),
                new Definition("passwordMinLength", "Minimum password length", "Security", ValueType.integer, List.of()),
                new Definition("locale", "Language", "Regional", ValueType.choice, List.of("en", "es", "de", "fr")),
                new Definition("timeZone", "Time zone", "Regional", ValueType.string, List.of()),
                new Definition("digest", "E-mail digest", "Notifications", ValueType.choice, List.of("Off", "Daily", "Weekly")),
                new Definition("dataRetentionDays", "Keep audit entries (days)", "Data", ValueType.integer, List.of())))
        .set("instance", "sessionTimeout", "60")
        .set("instance", "twoStep", "false")
        .set("instance", "passwordMinLength", "10")
        .set("instance", "locale", "en")
        .set("instance", "timeZone", "UTC")
        .set("instance", "digest", "Weekly")
        .set("instance", "dataRetentionDays", "365")
        .set("org:lumen", "twoStep", "true")
        .set("org:lumen", "sessionTimeout", "30")
        .set("org:lumen", "dataRetentionDays", "730")
        .set("team:platform", "sessionTimeout", "15")
        .set("user:u-101", "timeZone", "Europe/Madrid")
        .set("user:u-101", "digest", "Daily");

    // ── API keys ──────────────────────────────────────────────────────────────────────────
    var keys = new InMemoryResource<>(contract.requireResource("api-keys"), ApiKey.class, audit, "key-");
    keys.seed(
        new ApiKey("key-201", "Deploy pipeline", "u-102", List.of(KeyScope.read, KeyScope.write), "lw_live_7Kq2", KeyStatus.ACTIVE, LocalDate.now(clock).plusMonths(6), now.minusDays(120), now.minusMinutes(12)),
        new ApiKey("key-202", "Billing sync", "u-104", List.of(KeyScope.read), "lw_live_P3xd", KeyStatus.ACTIVE, LocalDate.now(clock).plusMonths(2), now.minusDays(80), now.minusHours(3)),
        new ApiKey("key-203", "Support widget", "u-106", List.of(KeyScope.read), "lw_live_aW9m", KeyStatus.ACTIVE, null, now.minusDays(40), now.minusDays(1)),
        new ApiKey("key-204", "Old reporting job", "u-103", List.of(KeyScope.read), "lw_live_Zt0r", KeyStatus.REVOKED, LocalDate.now(clock).minusDays(10), now.minusDays(300), now.minusDays(60)),
        new ApiKey("key-205", "Load tests", "u-103", List.of(KeyScope.read, KeyScope.write, KeyScope.admin), "lw_test_Hn4c", KeyStatus.ACTIVE, LocalDate.now(clock).plusDays(5), now.minusDays(7), now.minusDays(2)));
    keys.onCreate(k -> new ApiKey(k.id(), k.name(), k.owner(), k.scopes(),
        "lw_live_" + UUID.randomUUID().toString().substring(0, 4), KeyStatus.ACTIVE, k.expiresOn(), common.now(), null));
    keys.action("revoke", (k, in) -> {
      if (k.status() == KeyStatus.REVOKED) {
        throw BackendException.badRequest("already revoked");
      }
      return ItemAction.done(k.revoked(), k.name() + " is revoked");
    });

    // ── feature flags ─────────────────────────────────────────────────────────────────────
    var flags = new InMemoryResource<>(contract.requireResource("feature-flags"), FeatureFlag.class, audit, "flag-");
    flags.seed(
        new FeatureFlag("new-billing-page", "New billing page", "The redesigned invoices and plans page.", true, 50, now.minusDays(2)),
        new FeatureFlag("bulk-export", "Bulk export", "Export any list to CSV and spreadsheet.", true, 100, now.minusDays(20)),
        new FeatureFlag("ai-summaries", "Record summaries", "A short generated summary on top of long records.", false, 10, now.minusDays(5)),
        new FeatureFlag("dark-mode-default", "Dark mode by default", "New users start in dark mode.", false, 0, now.minusDays(30)),
        new FeatureFlag("sso-only", "Single sign-on only", "Password sign-in is turned off for members.", false, 0, now.minusDays(60)));
    flags.onCreate(f -> f.withEnabled(f.enabled(), common.now()));
    flags.onUpdate((before, after) -> new FeatureFlag(before.id(), after.name(), after.description(), after.enabled(), after.rolloutPercent(), common.now()));
    flags.action("enable", (f, in) -> {
      if (f.enabled()) {
        throw BackendException.badRequest("already enabled");
      }
      return ItemAction.done(f.withEnabled(true, common.now()), f.name() + " is on");
    });
    flags.action("disable", (f, in) -> {
      if (!f.enabled()) {
        throw BackendException.badRequest("already disabled");
      }
      return ItemAction.done(f.withEnabled(false, common.now()), f.name() + " is off");
    });

    // ── the organization ──────────────────────────────────────────────────────────────────
    var orgs = new InMemoryResource<>(contract.requireResource("organizations"), Organization.class, audit, "org-");
    orgs.seed(new Organization("current", CommonSampleData.ORGANIZATION, Organization.Plan.TEAM, Organization.Region.EU,
        "u-101", "billing@lumen.example.com", 12, now.minusDays(400)));
    orgs.onUpdate((before, after) -> new Organization(before.id(), after.name(), before.plan(), after.region(),
        before.owner(), after.billingEmail(), before.members(), before.createdAt()));
    orgs.action("export-data", (o, in) -> ItemAction.done(null, "Export started — the link arrives by e-mail in a few minutes"));
    orgs.action("transfer-ownership", (o, in) -> {
      var to = String.valueOf(in.get("newOwner"));
      var user = common.users().get(to).orElseThrow(() -> BackendException.badRequest("Pick an existing user"));
      return ItemAction.done(new Organization(o.id(), o.name(), o.plan(), o.region(), user.id(), o.billingEmail(),
          o.members(), o.createdAt()), "Ownership transferred to " + user.name());
    });
    orgs.action("close", (o, in) -> {
      throw new BackendException(409, "The sample organization stays open: closing is refused on sample data");
    });

    // ── notifications of the demo user ────────────────────────────────────────────────────
    common.notifications().seed(
        new Notification("n-1", "Key expires in 5 days", "Load tests (lw_test_Hn4c) expires soon.", "Security", Severity.warning, "/keys", true, now.minusMinutes(25)),
        new Notification("n-2", "Daniel Kim has not accepted the invitation", "Invited 2 days ago.", "Access", Severity.info, "/access/users", true, now.minusHours(5)),
        new Notification("n-3", "Two-step sign-in is now required", "Set at the organization level by Priya Raman.", "Settings", Severity.success, "/settings", false, now.minusDays(1)),
        new Notification("n-4", "3 refused sign-ins for Jonas Weber", "The account is suspended.", "Security", Severity.error, "/audit", true, now.minusDays(2)));

    // ── views ─────────────────────────────────────────────────────────────────────────────
    var views = new InMemoryViews()
        .view("home", params -> home(common, keys, flags))
        .view("search", params -> search(common, keys, flags, params.getOrDefault("q", "")));

    var ports = common.ports();
    ports.put("api-keys", keys);
    ports.put("feature-flags", flags);
    ports.put("organizations", orgs);
    return new Backend(contract, ports, views);
  }

  static HomeView home(CommonSampleData common, InMemoryResource<ApiKey> keys, InMemoryResource<FeatureFlag> flags) {
    var users = common.users().rows();
    long active = users.stream().filter(u -> u.status() == User.UserStatus.ACTIVE).count();
    long invited = users.stream().filter(u -> u.status() == User.UserStatus.INVITED).count();
    long liveKeys = keys.rows().stream().filter(k -> k.status() == KeyStatus.ACTIVE).count();
    long flagsOn = flags.rows().stream().filter(FeatureFlag::enabled).count();
    var byTeam = new ArrayList<Double>();
    var teamNames = new ArrayList<String>();
    for (var team : common.teams().rows()) {
      teamNames.add(team.name());
      byTeam.add((double) users.stream().filter(u -> team.id().equals(u.team())).count());
    }
    var recent = common.audit().resource().rows().stream()
        .sorted((a, b) -> b.at().compareTo(a.at()))
        .limit(5)
        .map(e -> new HomeView.Recent(e.at(), e.summary(), e.actor() + " · " + e.action(), "/audit"))
        .toList();
    return new HomeView(
        List.of(
            new HomeView.Kpi("users", "Active users", String.valueOf(active), null, "up", "+2 this month", "/access/users"),
            new HomeView.Kpi("invited", "Pending invitations", String.valueOf(invited), null, "neutral", "waiting to accept", "/access/users"),
            new HomeView.Kpi("keys", "Live API keys", String.valueOf(liveKeys), null, "neutral", "1 expires this week", "/keys"),
            new HomeView.Kpi("flags", "Flags on", String.valueOf(flagsOn), null, "up", "of " + flags.rows().size(), "/flags")),
        List.of(
            new HomeView.ChartSpec("sign-ins", "Sign-ins, last 7 days", "line",
                List.of("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"),
                List.of(new HomeView.Series("Sign-ins", List.of(42d, 51d, 48d, 57d, 61d, 18d, 12d)))),
            new HomeView.ChartSpec("by-team", "Members by team", "bar", teamNames,
                List.of(new HomeView.Series("Members", byTeam)))),
        recent);
  }

  static SearchView search(CommonSampleData common, InMemoryResource<ApiKey> keys,
      InMemoryResource<FeatureFlag> flags, String q) {
    var needle = q.toLowerCase(Locale.ROOT);
    var hits = new ArrayList<SearchView.Hit>();
    common.users().rows().stream()
        .filter(u -> (u.name() + " " + u.email()).toLowerCase(Locale.ROOT).contains(needle))
        .limit(5)
        .forEach(u -> hits.add(new SearchView.Hit(u.name(), u.email(), "/access/users/" + u.id(), "Users")));
    common.teams().rows().stream()
        .filter(t -> t.name().toLowerCase(Locale.ROOT).contains(needle))
        .limit(3)
        .forEach(t -> hits.add(new SearchView.Hit(t.name(), t.description(), "/access/teams/" + t.id(), "Teams")));
    keys.rows().stream()
        .filter(k -> (k.name() + " " + k.prefix()).toLowerCase(Locale.ROOT).contains(needle))
        .limit(3)
        .forEach(k -> hits.add(new SearchView.Hit(k.name(), k.prefix(), "/keys/" + k.id(), "API keys")));
    flags.rows().stream()
        .filter(f -> (f.id() + " " + f.name()).toLowerCase(Locale.ROOT).contains(needle))
        .limit(3)
        .forEach(f -> hits.add(new SearchView.Hit(f.name(), f.id(), "/flags/" + f.id(), "Feature flags")));
    return new SearchView(hits);
  }
}
