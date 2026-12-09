// The deep-nesting fixture (nested-tab-keys, nested-form-action-deep): a record whose tab holds
// sub-tabs whose level has its own action bar and a grid. The same classes as the Java, .NET and
// Python runners' (NtHotel › NtConditions › NtPrices › NtRate), bound in code to
// /conformance/nested/hotel/:id.
import {
  type ActionRequest,
  listOf,
  Message,
  RouteEntrySupplier,
  tab,
  title,
  toolbar,
  type RouteEntry,
  typeName,
} from "../../src/index.js";

/** A rate row of the deep-nesting fixture. */
export class NtRate {
  code = "";
  price = 0;
}

/** The level two tabs deep: a field, a grid and its own action bar. */
export class NtPrices {
  season = "High";
  @listOf(NtRate) rates: NtRate[] = [Object.assign(new NtRate(), { code: "BAR", price: 120 })];

  @toolbar()
  applyRate(request: ActionRequest): Message {
    const picked = request.selectedRowsOf("rates", NtRate).map((r) => r.code);
    return new Message(`Applied [${picked.join(", ")}] in ${this.season}`);
  }
}

export class NtConditions {
  @tab("Prices", { key: "prices" }) prices = new NtPrices();
  @tab("Offers", { key: "offers" }) offers = "none";
}

@title("Hotel")
export class NtHotel {
  id: string | null = null;
  @tab("General", { key: "general" }) name = "Hotel 42";
  @tab("Conditions", { key: "conditions" }) conditions = new NtConditions();
}

export class DeepNestingRoutes extends RouteEntrySupplier {
  routes(): RouteEntry[] {
    return [{ route: "conformance/nested/hotel/:id", viewModel: typeName(NtHotel) }];
  }
}

export const deepNestingCases: Record<string, Function> = {
  "nested-tab-keys": NtHotel,
  "nested-form-action-deep": NtHotel,
};

export const deepNestingClasses: Function[] = [NtHotel, DeepNestingRoutes];
