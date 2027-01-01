//! The shell: its menu, its header and what it starts with.

use mateu::prelude::*;

/// `menu!(App: "Home" => home)`: an app whose menu is one entry.
macro_rules! menu {
    ($app:ident: $label:literal => $item:ident) => {
        #[actions]
        impl $app {
            #[menu_item($label)]
            fn $item(&self) {}
        }
    };
}

#[ui("/conformance/app-in-code", app = "App in code")]
#[derive(Default)]
struct AppInCode {}

impl AppPage for AppInCode {
    fn shell(&self) -> Option<AppShell> {
        Some(AppShell {
            menu: vec![MenuEntry::new("A", "/a"), MenuEntry::new("G", "/g").submenus([MenuEntry::new("X", "/g/x")])],
            wire: wire::AppDto::new().title("App in code").variant(wire::AppVariantDto::HamburgerMenu).home_route("/a"),
            ..AppShell::default()
        })
    }
}

#[ui("/conformance/card-menu", app = "Card menu")]
#[derive(Default)]
struct CardMenuApp {}

impl AppPage for CardMenuApp {
    fn shell(&self) -> Option<AppShell> {
        let reservations = MenuEntry::new("Reservations", "/b/r").description("Search and modify reservations");
        Some(AppShell {
            menu: vec![MenuEntry::new("Bookings", "/b").cards().submenus([reservations]), MenuEntry::new("Plain", "/plain")],
            wire: wire::AppDto::new().title("Card menu").variant(wire::AppVariantDto::HamburgerMenu).home_route("/plain"),
            ..AppShell::default()
        })
    }
}

#[ui("/conformance/app-extras", app("Extras app", command_center = true))]
#[derive(Default)]
struct ExtrasApp {}
menu!(ExtrasApp: "Home" => home);

impl AppPage for ExtrasApp {
    fn has_notifications(&self) -> bool {
        true
    }
    fn has_global_search(&self) -> bool {
        true
    }
}
impl GlobalSearch for ExtrasApp {
    async fn global_search(&self, _: &str, _: &RequestContext) -> Result<Vec<SearchHit>, ActionError> {
        Ok(vec![])
    }
}

#[derive(Choices, Clone, Debug)]
enum Hotel {
    #[choice("palma")]
    Palma,
    #[allow(dead_code)]
    #[choice("madrid")]
    Madrid,
}

#[ui("/conformance/app-context", app = "Context app")]
#[derive(Default)]
struct ContextApp {}

#[actions]
impl ContextApp {
    #[app_context("Hotel")]
    fn hotel(&self) -> Hotel {
        Hotel::Palma
    }
    #[menu_item("Home")]
    fn home(&self) {}
}

#[derive(Choices, Clone, Debug)]
enum City {
    #[choice("palma")]
    Palma,
    #[choice("madrid")]
    Madrid,
}

#[ui("/conformance/app-context-default", app = "Context default")]
#[derive(Default)]
struct ContextDefaultApp {}

#[actions]
impl ContextDefaultApp {
    #[app_context(label = "City", default_value = "madrid")]
    fn city(&self) -> City {
        City::Madrid
    }
    #[menu_item("Home")]
    fn home(&self) {}
}

#[ui("/conformance/app-header-actions", app = "Header actions")]
#[derive(Default)]
struct HeaderActionsApp {}

fn header_action(id: &str, label: &str) -> wire::AppHeaderActionDto {
    wire::AppHeaderActionDto::new().action_id(id).label(label)
}

impl AppPage for HeaderActionsApp {
    fn header_actions(&self) -> Vec<wire::AppHeaderActionDto> {
        let exports = vec![header_action("exportPdf", "As PDF"), header_action("exportExcel", "As Excel")];
        vec![
            header_action("sync", "Sync now").icon("vaadin:refresh"),
            wire::AppHeaderActionDto::new().label("Export").icon("vaadin:download").children(exports),
        ]
    }
}

#[actions]
impl HeaderActionsApp {
    #[menu_item("Home")]
    fn home(&self) {}
    #[action]
    fn sync(&self) -> Message {
        Message::new("Synced")
    }
}

#[ui("/conformance/app-no-home", app = "No home app")]
#[derive(Default)]
struct NoHomeApp {}
menu!(NoHomeApp: "Orders" => orders);

#[ui(
    "/conformance/app-branding",
    app(
        "Branded app",
        layout = "SPLIT",
        accent_color = "#00796b",
        ask_label = "Ask Mateu",
        ask_icon = "vaadin:question",
        default_color_scheme = "dark"
    )
)]
#[derive(Default)]
struct BrandedApp {}
menu!(BrandedApp: "Home" => home);

#[ui("/conformance/app-back-link", app("Record", back_link = "parent"))]
#[derive(Default)]
struct BackLinkApp {}
menu!(BackLinkApp: "Overview" => overview);

#[ui("/conformance", title = "Records")]
#[derive(Default)]
struct BackLinkParent {
    name: Option<String>,
}

#[ui("/conformance/app-fabs", app = "Fab app")]
#[derive(Default)]
struct FabApp {}

#[actions]
impl FabApp {
    #[menu_item("Home")]
    fn home(&self) {}
    #[fab("vaadin:plus")]
    fn create(&self) {}
    #[fab("vaadin:question", button_style = "tertiary", order = 1)]
    fn help(&self) {}
}

#[ui("/conformance/app-in-code-full", app = "Full app in code")]
#[derive(Default)]
struct AppInCodeFull {}

impl AppPage for AppInCodeFull {
    fn shell(&self) -> Option<AppShell> {
        let option = |value: &str, label: &str| wire::OptionDto::new().value(value).label(label);
        let hotels = wire::AppContextSelectorDto::new().field_name("hotel").label("Hotel").options(vec![option("h1", "Hotel One"), option("h2", "Hotel Two")]);
        Some(AppShell {
            menu: vec![MenuEntry::new("A", "/a"), MenuEntry::new("B", "/b")],
            widgets: parts![Text::new("Hello widget")],
            idle_timeout_minutes: Some(15.0),
            idle_warning_seconds: Some(30),
            idle_sign_out_url: Some("/bye".into()),
            wire: wire::AppDto::new()
                .title("Full app in code")
                .subtitle("Every member")
                .home_route("/a")
                .home_base_url("https://orders.example.com")
                .home_server_side_type("com.example.OrdersHome")
                .home_uri_prefix("/orders")
                .home_consumed_route("/orders")
                .variant(wire::AppVariantDto::MenuOnLeft)
                .layout(wire::AppLayoutDto::Split)
                .favicon("/favicon.png")
                .logo("/logo.png")
                .drawer_closed(true)
                .style("background: white")
                .css_classes("branded")
                .accent_color("#00796b")
                .theme_toggle(true)
                .command_center_enabled(true)
                .access_keys(true)
                .mobile_qr(true)
                .live_updates(true)
                .shortcuts(vec![wire::AppShortcutDto::new().key("f9").route("/a").label("Go to A")])
                .header_values(vec![wire::HeaderValueDto::new().id("businessDate").label("Business date").value("2026-12-06")])
                .context_selectors(vec![hotels])
                .context_actions(vec![header_action("refresh", "Refresh").icon("vaadin:refresh")])
                .sse_url("/ai/sse")
                .follow_label("Follow")
                .following_label("Following"),
            ..AppShell::default()
        })
    }
}

#[ui(
    "/conformance/app-widgets",
    app = "Widgets app",
    logo = "/logo.png",
    favicon = "/favicon.png",
    drawer_closed,
    style = "background: white",
    css_classes = "branded"
)]
struct WidgetsApp {
    #[field(widget)]
    greeting: Component,
}
fresh!(WidgetsApp { greeting = Text::new("Hello widget") });
menu!(WidgetsApp: "Home" => home);

#[ui("/conformance/app-widget-supplier", app = "Supplied widgets app")]
#[derive(Default)]
struct WidgetSupplierApp {}
menu!(WidgetSupplierApp: "Home" => home);

impl AppPage for WidgetSupplierApp {
    fn widgets(&self) -> Option<Vec<Component>> {
        Some(parts![Text::new("First widget"), Text::new("Second widget")])
    }
}

cases! {
    "app-in-code" => AppInCode,
    "card-menu" => CardMenuApp,
    "app-extras" => ExtrasApp,
    "app-context" => ContextApp,
    "app-context-default" => ContextDefaultApp,
    "app-header-actions" => HeaderActionsApp,
    "app-no-home-content" => NoHomeApp,
    "app-branding" => BrandedApp,
    "app-back-link" => BackLinkApp,
    "app-fabs" => FabApp,
    "app-in-code-full" => AppInCodeFull,
    "app-widgets" => WidgetsApp,
    "app-widget-supplier" => WidgetSupplierApp;
    BackLinkParent,
}
