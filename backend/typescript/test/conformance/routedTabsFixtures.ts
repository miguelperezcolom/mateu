// The routed-tabs, sub-resource and back-link-chain fixtures (Java's RoutedTabsRoutes,
// ConformanceRoutes, ConformanceFlags; the same classes as the .NET and Python runners'): route
// chains authored in CODE (RouteEntrySupplier), feature flags, `@subresource` sub-listings.
import {
  app,
  AppVariant,
  Crud,
  FeatureFlags,
  inline,
  readOnly,
  RouteEntrySupplier,
  subresource,
  tab,
  title,
  type AppShell,
  type AppSupplier,
  type RouteEntry,
  typeName,
} from "../../src/index.js";

@app("Back link chain master", { backLink: "parent" })
export class BackLinkChainMaster {
  customerId: string | null = null;
}

export class BackLinkChainTab {
  note: string | null = "orders";
}

class DeliveryInfo {
  city = "Palma";
  days = 3;
}

export class BackLinkChainDeliveryTab {
  note: string | null = "delivery";
  shipping = new DeliveryInfo();
}

export class BackLinkShellMaster implements AppSupplier {
  customerId: string | null = null;
  getApp(): AppShell {
    return { title: "Back link shell master", backLink: "parent" };
  }
}

// ── Routed tabs: a record master whose registry children are its tabs ──────────────────────────

@app("Customer", { variant: AppVariant.TABS })
export class RtCustomerMaster {
  customerId: string | null = null;
}

@title("Orders")
export class RtOrdersTab {
  customerId: string | null = null;
  note: string | null = "orders";
}

export class RtNotesTab {
  customerId: string | null = null;
  text: string | null = "notes";
}

@app("Supplier", { variant: AppVariant.TABS })
export class RtSupplierMaster {
  supplierId: string | null = null;
}

@title("Network")
export class RtVcnPage {
  id: string | null = null;
  @tab("Subnets", { key: "subnets" }) subnetsNote = "subnets";
  @tab("Gateways", { key: "gateways" }) gatewaysNote = "gateways";
  @tab("Simulator", { key: "simulator", show: "simulator" }) simulatorNote = "simulator";
}

@app("Account", { variant: AppVariant.TABS })
export class RtAccountMaster {
  customerId: string | null = null;
}

export class RtOrder {
  id = "";
  customerId: string | null = null;
  status: string | null = null;

  static of(id: string, customerId: string, status: string): RtOrder {
    return Object.assign(new RtOrder(), { id, customerId, status });
  }

  toString(): string {
    return this.id ? `Order ${this.id}` : "New order";
  }
}

const RT_ORDERS = [RtOrder.of("7-1", "7", "OPEN"), RtOrder.of("7-2", "7", "SHIPPED"), RtOrder.of("8-1", "8", "OPEN")];

@title("Orders")
export class RtAccountOrders extends Crud(RtOrder) {
  customerId: string | null = null;
  fetch(): RtOrder[] {
    return RT_ORDERS.filter((o) => this.customerId === null || o.customerId === this.customerId);
  }
  get(id: string): RtOrder | undefined {
    return RT_ORDERS.find((o) => o.id === id);
  }
  save(): void {}
  delete(): void {}
}

// ── @subresource: a record's sub-listings stacked in its tabs ─────────────────────────────────

export class RtNetItem {
  id = "";
  vcnId: string | null = null;

  static of(id: string, vcnId: string): RtNetItem {
    return Object.assign(new RtNetItem(), { id, vcnId });
  }

  toString(): string {
    return this.id || "New item";
  }
}

abstract class RtItemsOfVcn extends Crud(RtNetItem) {
  vcnId: string | null = null;
  abstract items(): RtNetItem[];
  fetch(): RtNetItem[] {
    return this.items().filter((i) => i.vcnId === this.vcnId);
  }
  get(id: string): RtNetItem | undefined {
    return this.items().find((i) => i.id === id);
  }
  save(): void {}
  delete(): void {}
}

@title("Internet gateways")
export class RtInternetGateways extends RtItemsOfVcn {
  items(): RtNetItem[] {
    return [RtNetItem.of("ig1", "7")];
  }
}

@title("NAT gateways")
export class RtNatGateways extends RtItemsOfVcn {
  items(): RtNetItem[] {
    return [RtNetItem.of("nat1", "7"), RtNetItem.of("nat2", "8")];
  }
}

@title("Subnets")
export class RtSubnets extends RtItemsOfVcn {
  items(): RtNetItem[] {
    return [RtNetItem.of("s1", "7"), RtNetItem.of("s2", "7"), RtNetItem.of("s3", "7"), RtNetItem.of("s4", "8")];
  }
}

@title("VCN")
export class RtVcnDetail {
  @readOnly() id: string | null = null;
  @tab("Details", { key: "details" }) cidr = "10.0.0.0/16";
  @subresource(RtNatGateways, { tab: "gateways", order: 2, context: ["vcnId=id"] }) nat: RtNatGateways | null = null;
  @subresource(RtInternetGateways, { tab: "gateways", order: 1, help: "Gateways to the internet", context: ["vcnId=id"] }) internet: RtInternetGateways | null = null;
  @subresource(RtSubnets, { tab: "subnets", load: "EAGER", context: ["vcnId=id"] }) subnets: RtSubnets | null = null;
}

@title("Only subnets")
export class RtOnlySubnets {
  @readOnly() id: string | null = null;
  @subresource(RtSubnets) subnets: RtSubnets | null = null;
}

@title("Trap")
export class RtInlineTrap {
  name: string | null = null;
  @inline() nat: RtNatGateways | null = new RtNatGateways();
}

export class RoutedTabsRoutes extends RouteEntrySupplier {
  routes(): RouteEntry[] {
    const master = "conformance/rt/customers/:customerId";
    const suppliers = "conformance/rt/suppliers/:supplierId";
    return [
      {
        route: master,
        viewModel: typeName(RtCustomerMaster),
        children: [
          { route: "orders", viewModel: typeName(RtOrdersTab) },
          { route: "notes", viewModel: typeName(RtNotesTab) },
          { route: "audit", viewModel: typeName(RtNotesTab), show: "audit" },
        ],
      },
      {
        route: suppliers,
        viewModel: typeName(RtSupplierMaster),
        defaultChild: "notes",
        children: [
          { route: "orders", viewModel: typeName(RtOrdersTab) },
          { route: "notes", viewModel: typeName(RtNotesTab) },
        ],
      },
      { route: "conformance/rt/vcn/:id", viewModel: typeName(RtVcnPage) },
      {
        route: "conformance/rt/accounts/:customerId",
        viewModel: typeName(RtAccountMaster),
        children: [{ route: "orders", viewModel: typeName(RtAccountOrders) }],
      },
      { route: "conformance/rt/net/:id", viewModel: typeName(RtVcnDetail) },
      { route: "conformance/rt/only/:id", viewModel: typeName(RtOnlySubnets) },
      { route: "conformance/rt/trap", viewModel: typeName(RtInlineTrap) },
    ];
  }
}

export class ConformanceFlags extends FeatureFlags {
  isEnabled(flag: string): boolean | null {
    return flag === "audit" || flag === "simulator" ? false : null;
  }
}

export class ConformanceRoutes extends RouteEntrySupplier {
  routes(): RouteEntry[] {
    // flat, the child naming its parent (Python's idiom) — both spellings are accepted
    return [
      { route: "conformance/bl-chain/:customerId", viewModel: typeName(BackLinkChainMaster) },
      { route: "conformance/bl-chain/:customerId/orders", viewModel: typeName(BackLinkChainTab), parent: "conformance/bl-chain/:customerId" },
      { route: "conformance/bl-chain/:customerId/delivery", viewModel: typeName(BackLinkChainDeliveryTab), parent: "conformance/bl-chain/:customerId" },
      { route: "conformance/bl-shell/:customerId", viewModel: typeName(BackLinkShellMaster) },
      { route: "conformance/bl-shell/:customerId/orders", viewModel: typeName(BackLinkChainTab), parent: "conformance/bl-shell/:customerId" },
    ];
  }
}

export const routedTabsCases: Record<string, Function> = {
  "page-back-link-chain": BackLinkChainTab,
  "page-back-link-chain-nested": BackLinkChainDeliveryTab,
  "page-back-link-code-shell": BackLinkChainTab,
  "routed-tabs-master": RtCustomerMaster,
  "routed-tabs-master-on-tab": RtCustomerMaster,
  "routed-tabs-hidden-tab": RtCustomerMaster,
  "routed-tabs-default-child": RtSupplierMaster,
  "routed-tabs-tab": RtOrdersTab,
  "routed-tabs-segment-tab": RtNotesTab,
  "routed-tabs-keys": RtVcnPage,
  "routed-tabs-key-in-url": RtVcnPage,
  "routed-tabs-deep-link": RtCustomerMaster,
  "routed-tabs-crud-listing": RtAccountOrders,
  "routed-tabs-crud-search": RtAccountOrders,
  "routed-tabs-crud-new": RtAccountOrders,
  "subresource-page": RtVcnDetail,
  "subresource-only": RtOnlySubnets,
  "subresource-inline-trap": RtInlineTrap,
  "subresource-listing": RtSubnets,
  "subresource-search": RtSubnets,
};

/** Registered too: the masters, the supplier classes and the flags (discovered by the handler). */
export const routedTabsClasses: Function[] = [
  ...new Set(Object.values(routedTabsCases)),
  BackLinkChainMaster,
  BackLinkShellMaster,
  RtAccountMaster,
  RoutedTabsRoutes,
  ConformanceFlags,
  ConformanceRoutes,
];
