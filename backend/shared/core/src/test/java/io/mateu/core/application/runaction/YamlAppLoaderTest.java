package io.mateu.core.application.runaction;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.uidl.data.Menu;
import io.mateu.uidl.data.RouteLink;
import io.mateu.uidl.fluent.AppVariant;
import org.junit.jupiter.api.Test;

/**
 * The app loader builds an {@link io.mateu.uidl.fluent.AppShell} from a {@code type: AppShell}
 * DEFINITION file — the data-driven counterpart of an {@code @App} class. The app is a view bound
 * to a route like any other; this loader only turns the definition into a shell. Menu items ride
 * the same polymorphic {@code type:} discriminator as page layouts.
 */
class YamlAppLoaderTest {

  private final YamlAppLoader loader = new YamlAppLoader();
  private final com.fasterxml.jackson.databind.ObjectMapper mapper = YamlUidlMapperFactory.create();

  private io.mateu.uidl.fluent.AppShell parse(String yaml) throws Exception {
    return loader.parse(mapper.readTree(yaml));
  }

  @Test
  void scalarsMenuAndWidgetsAreReadOffAnAppShellDefinition() throws Exception {
    var app =
        parse(
            """
            type: AppShell
            title: Back office
            subtitle: Operations
            logo: /logo.png
            variant: MENU_ON_TOP
            menu:
              - type: RouteLink
                label: Orders
                route: orders
                icon: vaadin:cart
              - type: Menu
                label: Admin
                submenu:
                  - type: RouteLink
                    label: Users
                    route: users
            widgets:
              - type: Text
                text: v3.0
            """);

    assertThat(app).isNotNull();
    assertThat(app.title()).isEqualTo("Back office");
    assertThat(app.subtitle()).isEqualTo("Operations");
    assertThat(app.logo()).isEqualTo("/logo.png");
    assertThat(app.variant()).isEqualTo(AppVariant.MENU_ON_TOP);

    assertThat(app.menu()).hasSize(2);
    assertThat(app.menu().get(0))
        .isInstanceOfSatisfying(
            RouteLink.class,
            link -> {
              assertThat(link.label()).isEqualTo("Orders");
              assertThat(link.route()).isEqualTo("orders");
              assertThat(link.icon()).isEqualTo("vaadin:cart");
            });
    assertThat(app.menu().get(1))
        .isInstanceOfSatisfying(
            Menu.class,
            m -> {
              assertThat(m.label()).isEqualTo("Admin");
              assertThat(m.submenu()).hasSize(1);
            });
    assertThat(app.widgets()).hasSize(1);
    // No explicit homeRoute: defaults to the first navigable menu item.
    assertThat(app.homeRoute()).isEqualTo("orders");
  }

  @Test
  void anExplicitHomeRouteWinsOverTheFirstMenuItem() throws Exception {
    var app =
        parse(
            """
            type: AppShell
            title: X
            homeRoute: dashboard
            menu:
              - type: RouteLink
                label: Orders
                route: orders
            """);
    assertThat(app.homeRoute()).isEqualTo("dashboard");
  }

  @Test
  void aDefinitionThatIsNotAnAppShellYieldsNull() throws Exception {
    // A plain page definition is not an app shell — the loader leaves it to the page path.
    var app =
        parse(
            """
            type: VerticalLayout
            content:
              - type: Text
                text: hi
            """);
    assertThat(app).isNull();
  }

  @Test
  void accentColorAndBackLinkAreAuthorableOnAnAppShellDefinition() throws Exception {
    var app =
        parse(
            """
            type: AppShell
            title: Customer
            variant: TABS
            accentColor: "#D2232A"
            backLink: PARENT
            """);
    assertThat(app.accentColor()).isEqualTo("#D2232A");
    assertThat(app.backLink()).isEqualTo(io.mateu.uidl.annotations.BackLink.PARENT);

    var plain = parse("type: AppShell\ntitle: X\nbackLink: nonsense\n");
    assertThat(plain.accentColor()).isNull();
    assertThat(plain.backLink()).isEqualTo(io.mateu.uidl.annotations.BackLink.BREADCRUMBS);
    assertThat(parse("type: AppShell\ntitle: X\n").backLink()).isNull();
  }

  @Test
  void webMcpIsOffUnlessTheShellSwitchesItOn() throws Exception {
    assertThat(parse("type: AppShell\ntitle: Desk\nwebMcp: true\n").webMcp()).isTrue();
    assertThat(parse("type: AppShell\ntitle: Desk\n").webMcp()).isNull();
  }
}
