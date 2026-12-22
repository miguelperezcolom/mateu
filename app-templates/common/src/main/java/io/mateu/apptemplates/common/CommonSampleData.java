package io.mateu.apptemplates.common;

import io.mateu.apptemplates.common.backend.ActionResult;
import io.mateu.apptemplates.common.backend.BackendException;
import io.mateu.apptemplates.common.backend.ResourcePort;
import io.mateu.apptemplates.common.backend.memory.AuditTrail;
import io.mateu.apptemplates.common.backend.memory.InMemoryResource;
import io.mateu.apptemplates.common.backend.memory.ItemAction;
import io.mateu.apptemplates.common.contract.AppTemplateContract;
import io.mateu.apptemplates.common.identity.Role;
import io.mateu.apptemplates.common.identity.Team;
import io.mateu.apptemplates.common.identity.User;
import io.mateu.apptemplates.common.identity.User.UserStatus;
import io.mateu.apptemplates.common.notifications.Notification;
import io.mateu.apptemplates.common.settings.InMemorySettings;
import io.mateu.apptemplates.common.settings.SettingScope;
import io.mateu.apptemplates.common.settings.SettingScope.ScopeKind;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * The common modules on invented sample data: people, roles, teams, the four setting levels and a
 * short history. Every name is made up. A template adds its own resources, settings and
 * notifications on top ({@link #ports()} is mutable until the {@code Backend} is built).
 */
public class CommonSampleData {

  public static final String ORGANIZATION = "Lumen Works";

  private final AppTemplateContract contract;
  private final Clock clock;
  private final AuditTrail audit;
  private final Map<String, ResourcePort<?>> ports = new LinkedHashMap<>();
  private final InMemoryResource<User> users;
  private final InMemoryResource<Role> roles;
  private final InMemoryResource<Team> teams;
  private final InMemoryResource<SettingScope> scopes;
  private final InMemoryResource<Notification> notifications;

  public CommonSampleData(AppTemplateContract contract, Clock clock, List<String> permissions) {
    this.contract = contract;
    this.clock = clock;
    this.audit = new AuditTrail(contract.requireResource("audit-events"), clock);
    var now = now();

    roles = new InMemoryResource<>(contract.requireResource("roles"), Role.class, audit, "role-");
    roles.seed(
        new Role("admin", "Administrator", "Everything, including users, settings and the danger zone.", permissions, true, 2),
        new Role("operator", "Operator", "Runs the day to day: acts on records, cannot change settings.", permissions.stream().filter(p -> !p.startsWith("settings")).toList(), true, 3),
        new Role("auditor", "Auditor", "Reads everything and the audit log; changes nothing.", permissions.stream().filter(p -> p.endsWith(":read")).toList(), true, 1),
        new Role("member", "Member", "Reads and works on their own records.", List.of(), true, 6));
    roles.onUpdate((before, after) -> new Role(before.id(), after.name(), after.description(), after.permissions(), before.builtIn(), before.members()));
    roles.onCreate(r -> new Role(r.id(), r.name(), r.description(), r.permissions(), false, 0));

    teams = new InMemoryResource<>(contract.requireResource("teams"), Team.class, audit, "team-");
    teams.seed(
        new Team("platform", "Platform", "Infrastructure, deployments and on-call.", "u-102", 4),
        new Team("billing", "Billing", "Invoices, plans and payment providers.", "u-104", 3),
        new Team("support", "Support", "First line for every customer question.", "u-106", 3),
        new Team("growth", "Growth", "Onboarding, trials and product analytics.", "u-108", 2));
    teams.onUpdate((before, after) -> new Team(before.id(), after.name(), after.description(), after.lead(), before.members()));
    teams.onCreate(t -> new Team(t.id(), t.name(), t.description(), t.lead(), 0));

    users = new InMemoryResource<>(contract.requireResource("users"), User.class, audit, "u-");
    users.seed(
        user("u-101", "Alex Morgan", "alex.morgan@example.com", UserStatus.ACTIVE, List.of("admin"), "platform", now.minusMinutes(5), now.minusDays(400)),
        user("u-102", "Priya Raman", "priya.raman@example.com", UserStatus.ACTIVE, List.of("admin", "operator"), "platform", now.minusHours(2), now.minusDays(380)),
        user("u-103", "Tomás Ferreira", "tomas.ferreira@example.com", UserStatus.ACTIVE, List.of("operator"), "platform", now.minusHours(20), now.minusDays(300)),
        user("u-104", "Ingrid Solberg", "ingrid.solberg@example.com", UserStatus.ACTIVE, List.of("operator"), "billing", now.minusDays(1), now.minusDays(290)),
        user("u-105", "Kwame Mensah", "kwame.mensah@example.com", UserStatus.ACTIVE, List.of("auditor"), "billing", now.minusDays(3), now.minusDays(250)),
        user("u-106", "Mei Lin", "mei.lin@example.com", UserStatus.ACTIVE, List.of("operator", "member"), "support", now.minusHours(6), now.minusDays(200)),
        user("u-107", "Jonas Weber", "jonas.weber@example.com", UserStatus.SUSPENDED, List.of("member"), "support", now.minusDays(45), now.minusDays(190)),
        user("u-108", "Sofia Russo", "sofia.russo@example.com", UserStatus.ACTIVE, List.of("member"), "growth", now.minusDays(2), now.minusDays(120)),
        user("u-109", "Amara Okafor", "amara.okafor@example.com", UserStatus.ACTIVE, List.of("member"), "growth", now.minusHours(30), now.minusDays(90)),
        user("u-110", "Daniel Kim", "daniel.kim@example.com", UserStatus.INVITED, List.of("member"), "billing", null, now.minusDays(2)),
        user("u-111", "Lucía Navarro", "lucia.navarro@example.com", UserStatus.ACTIVE, List.of("member"), "support", now.minusDays(4), now.minusDays(60)),
        user("u-112", "Oliver Grant", "oliver.grant@example.com", UserStatus.INVITED, List.of("member"), "support", null, now.minusDays(1)));
    users.onCreate(u -> new User(u.id(), u.name(), u.email(), UserStatus.INVITED, u.roles(), u.team(), null, now()));
    users.onUpdate((before, after) -> new User(before.id(), after.name(), after.email(), before.status(), after.roles(), after.team(), before.lastSignInAt(), before.createdAt()));
    users.action("suspend", (u, in) -> {
      if (u.status() == UserStatus.SUSPENDED) {
        throw BackendException.badRequest("already suspended");
      }
      return ItemAction.done(u.withStatus(UserStatus.SUSPENDED), u.name() + " is suspended");
    });
    users.action("reactivate", (u, in) -> {
      if (u.status() != UserStatus.SUSPENDED) {
        throw BackendException.badRequest("not suspended");
      }
      return ItemAction.done(u.withStatus(UserStatus.ACTIVE), u.name() + " is active again");
    });
    users.action("send-password-reset", (u, in) -> {
      if (u.status() == UserStatus.SUSPENDED) {
        throw BackendException.badRequest(u.name() + " is suspended: reactivate them first");
      }
      return ItemAction.done(null, "A password reset link is on its way to " + u.email());
    });

    scopes = new InMemoryResource<>(contract.requireResource("setting-scopes"), SettingScope.class, audit, "scope-");
    scopes.seed(
        new SettingScope("instance", "Instance", ScopeKind.instance, null),
        new SettingScope("org:lumen", "Organization · " + ORGANIZATION, ScopeKind.organization, "instance"),
        new SettingScope("team:platform", "Team · Platform", ScopeKind.team, "org:lumen"),
        new SettingScope("user:u-101", "User · Alex Morgan (you)", ScopeKind.user, "team:platform"));

    notifications = new InMemoryResource<>(contract.requireResource("notifications"), Notification.class, null, "n-");
    notifications.action("mark-read", (n, in) -> ItemAction.done(n.read(), null));
    notifications.collectionAction("mark-all-read", in -> {
      var unread = notifications.rows().stream().filter(Notification::unread).toList();
      unread.forEach(n -> notifications.put(n.read()));
      return ActionResult.message(unread.size() + " marked as read");
    });

    audit.seed(now.minusDays(3).withHour(9).withMinute(12).withSecond(0).withNano(0), "Priya Raman", "update", "Role", "operator", "Changed Operator");
    audit.seed(now.minusDays(2).withHour(16).withMinute(40).withSecond(0).withNano(0), "Alex Morgan", "create", "User", "u-110", "Created Daniel Kim");
    audit.seed(now.minusDays(1).withHour(11).withMinute(5).withSecond(0).withNano(0), "Alex Morgan", "suspend", "User", "u-107", "Jonas Weber is suspended");
    audit.seed(now.minusHours(26).withSecond(0).withNano(0), "Alex Morgan", "create", "User", "u-112", "Created Oliver Grant");

    ports.put("users", users);
    ports.put("roles", roles);
    ports.put("teams", teams);
    ports.put("setting-scopes", scopes);
    ports.put("audit-events", audit.resource());
    ports.put("notifications", notifications);
  }

  /** The settings port, with a template's own definitions and values. */
  public InMemorySettings settings(List<InMemorySettings.Definition> definitions) {
    var settings =
        new InMemorySettings(contract.requireResource("settings"), audit, scopes.rows(), definitions);
    ports.put("settings", settings);
    return settings;
  }

  public Map<String, ResourcePort<?>> ports() {
    return ports;
  }

  public AuditTrail audit() {
    return audit;
  }

  public InMemoryResource<User> users() {
    return users;
  }

  public InMemoryResource<Role> roles() {
    return roles;
  }

  public InMemoryResource<Team> teams() {
    return teams;
  }

  public InMemoryResource<Notification> notifications() {
    return notifications;
  }

  public LocalDateTime now() {
    return LocalDateTime.now(clock).withNano(0);
  }

  private static User user(
      String id, String name, String email, UserStatus status, List<String> roles, String team,
      LocalDateTime lastSignIn, LocalDateTime created) {
    return new User(id, name, email, status, roles, team,
        lastSignIn == null ? null : lastSignIn.withNano(0), created.withNano(0));
  }
}
