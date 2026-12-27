//! What is around the form: titles, banners, badges, figures, decorations and access.

use mateu::prelude::*;

#[ui("/conformance/page-header", title = "Requisition 4471", subtitle = "Pending approval", overline = "Requisitions")]
struct PageHeader {
    #[field(kpi = "Amount")]
    amount: String,
    #[field(timestamp = "Last updated")]
    updated_at: String,
    notes: String,
}
fresh!(PageHeader { amount = "1,240 €", updated_at = "2026-07-20 12:00", notes = "" });

#[ui("/conformance/banner", title = "Banner page")]
struct BannerPage {
    name: String,
}
fresh!(BannerPage { name = "Ada" });

#[actions]
impl BannerPage {
    #[banner("INFO", "Heads up")]
    fn info(&self) -> String {
        "Something to note".into()
    }
}

#[ui("/conformance/banner-options", title = "Banners")]
struct BannerOptionsPage {
    name: String,
}
fresh!(BannerOptionsPage { name = "Ada" });

#[actions]
impl BannerOptionsPage {
    #[banner("WARNING", "Maintenance", closeable = true, timeout_seconds = 10)]
    fn maintenance(&self) -> String {
        "Tonight at 22:00".into()
    }
}

#[ui("/conformance/static-view", title = "About", static_view)]
struct StaticAbout {
    heading: String,
}
fresh!(StaticAbout { heading = "This page never changes" });

#[ui("/conformance/compact", title = "Compact page", compact)]
struct CompactPage {
    name: String,
    email: String,
}
fresh!(CompactPage { name = "Ada", email = "ada@example.com" });

#[ui("/conformance/access-annotations", title = "Access annotations")]
struct AccessAnnotations {
    name: String,
    #[field(eyes_only(roles = ["hr"]))]
    salary: String,
    #[field(read_only_unless(roles = ["manager"]))]
    notes: String,
}
fresh!(AccessAnnotations { name = "Ada", salary = "100k", notes = "n/a" });

#[actions]
impl AccessAnnotations {
    #[button]
    #[disabled_unless(roles = ["manager"])]
    fn approve(&self) {}
}

#[ui("/conformance/peer-nav", title = "Record 2")]
struct PeerNavPage {
    name: String,
}
fresh!(PeerNavPage { name = "Two" });

impl Page for PeerNavPage {
    fn peers(&self) -> Option<wire::PeerNavDto> {
        Some(wire::PeerNavDto::new().prev_label("Record 1").prev_route("/records/1").next_label("Record 3").next_route("/records/3"))
    }
}

#[ui("/conformance/page-no-breadcrumbs", title = "Welcome", no_breadcrumbs)]
#[derive(Default)]
struct PageNoBreadcrumbs {
    name: Option<String>,
}

#[ui("/conformance/page-breadcrumbs", title = "Order 7", breadcrumbs(("Home", "/"), ("Orders", "/orders")))]
#[derive(Default)]
struct PageBreadcrumbs {
    name: Option<String>,
}

#[ui("/conformance/page-decorations", title = "Customer")]
struct PageDecorationsPage {
    #[field(page_avatar)]
    avatar: Component,
    #[field(page_header)]
    banner: Component,
    #[field(page_footer)]
    legal: Component,
    name: String,
}
fresh!(PageDecorationsPage {
    avatar = Avatar::new("Ada Lovelace"),
    banner = Text::new("Gold member"),
    legal = Text::new("Data kept for five years"),
    name = "Ada",
});

#[ui("/conformance/page-decorations-supplied", title = "Customer")]
struct SuppliedDecorationsPage {
    name: String,
}
fresh!(SuppliedDecorationsPage { name = "Ada" });

impl Page for SuppliedDecorationsPage {
    fn header(&self) -> Option<Vec<Component>> {
        Some(parts![Text::new("Gold member"), Text::new("Since 2019")])
    }
    fn footer(&self) -> Option<Vec<Component>> {
        Some(parts![Text::new("Data kept for five years")])
    }
    fn avatar(&self) -> Option<Component> {
        Some(Avatar::new("Ada Lovelace").into())
    }
}

/// A key figure and a tab that need attention, beside others that do not.
#[ui("/conformance/tones", title = "Order")]
struct Tones {
    #[field(kpi = "Total")]
    total: String,
    #[field(kpi = "Pending")]
    pending: String,
    #[field(tab("Lines", key = "lines"))]
    product: String,
    #[field(tab("Notes", key = "remarks"))]
    note: String,
    #[field(tab = "History")]
    last: String,
}
fresh!(Tones { total = "1,240 €", pending = "992 €", product = "Desk", note = "None", last = "Created" });

impl Page for Tones {
    fn tone_of(&self, name: &str) -> Option<String> {
        let tone = match name {
            "pending" => "danger",
            "lines" => "warning",
            "Notes" => "info",
            "total" => "none",
            _ => return None,
        };
        Some(tone.into())
    }
}

#[ui("/conformance/key-figures", title = "Stay")]
struct KeyFiguresPage {
    #[field(kpi = "Arrival", date)]
    arrival: String,
    #[field(kpi = "Balance", money)]
    balance: f64,
    #[field(kpi = "Nights")]
    nights: i64,
    guest: String,
}
fresh!(KeyFiguresPage { arrival = "2027-05-03", balance = 1552.75, nights = 7, guest = "Ada" });

#[ui("/conformance/welcome-banner", title = "Onboarding", welcome_banner(subtitle = "Three steps and you are done"))]
#[derive(Default)]
struct WelcomeBannerPage {
    name: String,
}

#[ui("/conformance/page-suppliers", title = "Declared title", page_title = "Declared tab title", subtitle = "Declared subtitle")]
struct PageSuppliersPage {
    name: String,
}
fresh!(PageSuppliersPage { name = "Ada" });

#[actions]
impl PageSuppliersPage {
    #[action]
    fn refresh(&self) {}
    #[action]
    fn save(&self) {}
}

impl Page for PageSuppliersPage {
    fn page_title(&self) -> Option<String> {
        Some("Booking 42 — Hotel".into())
    }
    fn title(&self) -> Option<String> {
        Some("Booking 42".into())
    }
    fn subtitle(&self) -> Option<String> {
        Some("Arrives today".into())
    }
    fn banners(&self) -> Option<Vec<PageBanner>> {
        Some(vec![PageBanner::new("WARNING", "Overbooked").description("Two rooms short").closeable().timeout_seconds(30)])
    }
    fn header_badges(&self) -> Option<Vec<Component>> {
        Some(parts![Badge::new("VIP"), Badge::new(" ")])
    }
    fn toolbar(&self) -> Option<Vec<Component>> {
        Some(parts![Button::new("Refresh", "refresh").button_style("primary")])
    }
    fn buttons(&self) -> Option<Vec<Component>> {
        Some(parts![Button::new("Save", "save")])
    }
    fn page_width(&self) -> Option<String> {
        Some("fullWidth".into())
    }
    fn commands(&self) -> Vec<UiCommand> {
        vec![UiCommand::announce("Booking loaded")]
    }
}

#[ui("/conformance/page-title", page_title = "Reports — Hotel", page_width = "edgeToEdge")]
struct PageTitlePage {
    name: String,
}
fresh!(PageTitlePage { name = "Ada" });

#[ui("/conformance/page-favicon", title = "Page with its own icon", favicon = "/page-icon.png")]
struct PageFavicon {
    name: String,
}
fresh!(PageFavicon { name = "Ada" });

cases! {
    "page-header" => PageHeader,
    "banner" => BannerPage,
    "banner-options" => BannerOptionsPage,
    "static-view" => StaticAbout,
    "compact" => CompactPage,
    "access-annotations" => AccessAnnotations,
    "peer-nav" => PeerNavPage,
    "page-no-breadcrumbs" => PageNoBreadcrumbs,
    "page-breadcrumbs" => PageBreadcrumbs,
    "page-decorations" => PageDecorationsPage,
    "page-decorations-supplied" => SuppliedDecorationsPage,
    "tones" => Tones,
    "key-figures" => KeyFiguresPage,
    "welcome-banner" => WelcomeBannerPage,
    "page-suppliers" => PageSuppliersPage,
    "page-title" => PageTitlePage,
    "page-favicon" => PageFavicon,
}
