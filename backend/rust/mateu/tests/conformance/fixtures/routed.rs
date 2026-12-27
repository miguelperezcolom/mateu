//! Routes with tabs, and the lists a record's page has in its tabs.

use mateu::prelude::*;
use mateu::{Mateu, MateuBuilder, RequestContext, Route};
use serde_json::{Value, json};

/// The request, with a real seal of this server where the corpus has `<seal>`: the one the list's page is drawn with.
pub async fn sealed(mateu: &Mateu, mut request: Value) -> Value {
    let Some(route) = request["route"].as_str().filter(|r| r.contains("<seal>")).map(String::from) else { return request };
    let page = mateu.answer(&json!({"route": "/conformance/rt/net/7"}), &RequestContext::default()).await.expect("the page of the list");
    let path = route.split('?').next().unwrap_or_default();
    let drawn = page.to_string();
    let mark = drawn.split(&format!("\"{path}?")).nth(1).and_then(|r| r.split('"').next()).expect("the list is in its page");
    let seal = mark.split("_seal=").nth(1).expect("a seal");
    request["route"] = route.replace("<seal>", seal).into();
    request
}

#[model(app(title = "Back link chain master", back_link = "parent"))]
#[derive(Default)]
struct BackLinkChainMaster {
    customer_id: Option<String>,
}

#[model]
struct BackLinkChainTab {
    note: String,
}
fresh!(BackLinkChainTab { note = "orders" });

#[model]
struct DeliveryInfo {
    city: String,
    days: i64,
}
fresh!(DeliveryInfo { city = "Palma", days = 3 });

#[model]
struct BackLinkChainDeliveryTab {
    note: String,
    shipping: DeliveryInfo,
}
fresh!(BackLinkChainDeliveryTab { note = "delivery", shipping = DeliveryInfo::default() });

#[model(app)]
#[derive(Default)]
struct BackLinkShellMaster {
    customer_id: Option<String>,
}
impl AppPage for BackLinkShellMaster {
    fn shell(&self) -> Option<AppShell> {
        let wire = mateu::wire::AppDto::new().title("Back link shell master");
        Some(AppShell { back_link_to_parent: true, wire, ..AppShell::default() })
    }
}

#[model(app(title = "Customer", variant = "TABS"))]
#[derive(Default)]
struct RtCustomerMaster {
    customer_id: Option<String>,
}

#[model(title = "Orders")]
struct RtOrdersTab {
    customer_id: Option<String>,
    note: String,
}
fresh!(RtOrdersTab { customer_id = None, note = "orders" });

#[model]
struct RtNotesTab {
    customer_id: Option<String>,
    text: String,
}
fresh!(RtNotesTab { customer_id = None, text = "notes" });

#[model(app(title = "Supplier", variant = "TABS"))]
#[derive(Default)]
struct RtSupplierMaster {
    supplier_id: Option<String>,
}

#[model(title = "Network")]
struct RtVcnPage {
    id: Option<String>,
    #[field(tab("Subnets", key = "subnets"))]
    subnets_note: String,
    #[field(tab("Gateways", key = "gateways"))]
    gateways_note: String,
    #[field(tab("Simulator", key = "simulator", show = "simulator"))]
    simulator_note: String,
}
fresh!(RtVcnPage { id = None, subnets_note = "subnets", gateways_note = "gateways", simulator_note = "simulator" });

#[model(app(title = "Account", variant = "TABS"))]
#[derive(Default)]
struct RtAccountMaster {
    customer_id: Option<String>,
}

#[model]
#[derive(Default)]
struct RtOrder {
    id: String,
    customer_id: Option<String>,
    status: Option<String>,
}
impl std::fmt::Display for RtOrder {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        if self.id.is_empty() { f.write_str("New order") } else { write!(f, "Order {}", self.id) }
    }
}

fn orders() -> Vec<RtOrder> {
    let of = |id: &str, customer: &str, status: &str| RtOrder { id: id.into(), customer_id: Some(customer.into()), status: Some(status.into()) };
    vec![of("7-1", "7", "OPEN"), of("7-2", "7", "SHIPPED"), of("8-1", "8", "OPEN")]
}

#[model(title = "Orders")]
#[derive(Default)]
struct RtAccountOrders {
    customer_id: Option<String>,
}
impl Crud for RtAccountOrders {
    type Row = RtOrder;
    async fn fetch(&self, _: &str) -> Result<Vec<RtOrder>, ActionError> {
        Ok(orders().into_iter().filter(|o| self.customer_id.is_none() || o.customer_id == self.customer_id).collect())
    }
    async fn get(&self, id: &str) -> Result<Option<RtOrder>, ActionError> {
        Ok(orders().into_iter().find(|o| o.id == id))
    }
    async fn save(&self, _: RtOrder) -> Result<(), ActionError> {
        Ok(())
    }
    async fn delete(&self, _: &str) -> Result<(), ActionError> {
        Ok(())
    }
}

#[model]
#[derive(Default)]
struct RtNetItem {
    id: String,
    vcn_id: Option<String>,
}
impl std::fmt::Display for RtNetItem {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(if self.id.is_empty() { "New item" } else { &self.id })
    }
}

macro_rules! items_of_vcn {
    ($list:ident, $title:literal, [$(($id:literal, $vcn:literal)),*]) => {
        #[model(title = $title)]
        #[derive(Default)]
        struct $list {
            vcn_id: Option<String>,
        }
        impl $list {
            fn items() -> Vec<RtNetItem> {
                vec![$(RtNetItem { id: $id.into(), vcn_id: Some($vcn.into()) }),*]
            }
        }
        impl Crud for $list {
            type Row = RtNetItem;
            async fn fetch(&self, _: &str) -> Result<Vec<RtNetItem>, ActionError> {
                Ok(Self::items().into_iter().filter(|i| i.vcn_id == self.vcn_id).collect())
            }
            async fn get(&self, id: &str) -> Result<Option<RtNetItem>, ActionError> {
                Ok(Self::items().into_iter().find(|i| i.id == id))
            }
            async fn save(&self, _: RtNetItem) -> Result<(), ActionError> {
                Ok(())
            }
            async fn delete(&self, _: &str) -> Result<(), ActionError> {
                Ok(())
            }
        }
    };
}
items_of_vcn!(RtInternetGateways, "Internet gateways", [("ig1", "7")]);
items_of_vcn!(RtNatGateways, "NAT gateways", [("nat1", "7"), ("nat2", "8")]);
items_of_vcn!(RtSubnets, "Subnets", [("s1", "7"), ("s2", "7"), ("s3", "7"), ("s4", "8")]);

#[model(title = "VCN")]
struct RtVcnDetail {
    #[field(read_only)]
    id: Option<String>,
    #[field(tab("Details", key = "details"))]
    cidr: String,
    #[field(subresource("gateways", order = 2, context = ["vcnId=id"]))]
    nat: RtNatGateways,
    #[field(subresource("gateways", order = 1, help = "Gateways to the internet", context = ["vcnId=id"]))]
    internet: RtInternetGateways,
    #[field(subresource("subnets", load = "EAGER", context = ["vcnId=id"]))]
    subnets: RtSubnets,
}
fresh!(RtVcnDetail {
    id = None,
    cidr = "10.0.0.0/16",
    nat = RtNatGateways::default(),
    internet = RtInternetGateways::default(),
    subnets = RtSubnets::default(),
});

#[model(title = "Only subnets")]
#[derive(Default)]
struct RtOnlySubnets {
    #[field(read_only)]
    id: Option<String>,
    #[field(subresource)]
    subnets: RtSubnets,
}

#[model(title = "Trap")]
#[derive(Default)]
struct RtInlineTrap {
    name: Option<String>,
    #[field(inline)]
    nat: RtNatGateways,
}

pub fn pages(mateu: MateuBuilder) -> MateuBuilder {
    let chain = "conformance/bl-chain/:customerId";
    let shell = "conformance/bl-shell/:customerId";
    mateu
        .route(
            Route::to::<RtCustomerMaster>("conformance/rt/customers/:customerId")
                .child(Route::to::<RtOrdersTab>("orders"))
                .child(Route::to::<RtNotesTab>("notes"))
                .child(Route::to::<RtNotesTab>("audit").show("audit")),
        )
        .route(
            Route::to::<RtSupplierMaster>("conformance/rt/suppliers/:supplierId")
                .default_child("notes")
                .child(Route::to::<RtOrdersTab>("orders"))
                .child(Route::to::<RtNotesTab>("notes")),
        )
        .route(Route::to::<RtVcnPage>("conformance/rt/vcn/:id"))
        .route(Route::to::<RtAccountMaster>("conformance/rt/accounts/:customerId").child(Route::to::<RtAccountOrders>("orders")))
        .route(Route::to::<RtVcnDetail>("conformance/rt/net/:id"))
        .route(Route::to::<RtOnlySubnets>("conformance/rt/only/:id"))
        .route(Route::to::<RtInlineTrap>("conformance/rt/trap"))
        .route(Route::to::<BackLinkChainMaster>(chain))
        .route(Route::to::<BackLinkChainTab>(format!("{chain}/orders")).under(chain))
        .route(Route::to::<BackLinkChainDeliveryTab>(format!("{chain}/delivery")).under(chain))
        .route(Route::to::<BackLinkShellMaster>(shell))
        .route(Route::to::<BackLinkChainTab>(format!("{shell}/orders")).under(shell))
        .flags(|flag| matches!(flag, "audit" | "simulator").then_some(false))
}

pub fn page_of(case: &str) -> Option<&'static str> {
    Some(match case {
        "page-back-link-chain" | "page-back-link-code-shell" => "BackLinkChainTab",
        "page-back-link-chain-nested" => "BackLinkChainDeliveryTab",
        "routed-tabs-master" | "routed-tabs-master-on-tab" | "routed-tabs-hidden-tab" | "routed-tabs-deep-link" => "RtCustomerMaster",
        "routed-tabs-default-child" => "RtSupplierMaster",
        "routed-tabs-tab" => "RtOrdersTab",
        "routed-tabs-segment-tab" => "RtNotesTab",
        "routed-tabs-keys" | "routed-tabs-key-in-url" => "RtVcnPage",
        "routed-tabs-crud-listing" | "routed-tabs-crud-search" | "routed-tabs-crud-new" => "RtAccountOrders",
        "subresource-page" => "RtVcnDetail",
        "subresource-only" => "RtOnlySubnets",
        "subresource-inline-trap" => "RtInlineTrap",
        "subresource-listing" | "subresource-search" => "RtSubnets",
        _ => return None,
    })
}
