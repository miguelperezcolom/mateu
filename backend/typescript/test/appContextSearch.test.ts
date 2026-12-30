// `_appcontext-search-<field>`: the header picker's search.
import { describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { app, appContext, eyesOnly, typeName, ui } from "../src/index.js";

type J = Record<string, any>;

@ui("shell")
@app({})
class Shell {
  @appContext("Hotel") hotel() {
    return [{ value: "1", label: "Mirador Centre" }, { value: "2", label: "Harbour" }];
  }
  @appContext() @eyesOnly({ roles: ["boss"] }) ledger() {
    return [{ value: "x", label: "Secret" }];
  }
}

const search = (field: string, searchText: string) => {
  const handler = createSyncHandler(new MateuRegistry([Shell]));
  return withRequest({ identity: { name: "ana" } }, () =>
    handler.handle({ serverSideType: typeName(Shell), route: "shell", actionId: `_appcontext-search-${field}`, parameters: { searchText } })) as Promise<J>;
};

describe("context selector search", () => {
  test("filters by label", async () => {
    const answer = await search("hotel", "mir");
    expect(answer.fragments[0].data._appcontext_hotel).toEqual({ content: [{ value: "1", label: "Mirador Centre" }], totalElements: 1, pageSize: 1, pageNumber: 0 });
    expect((await search("hotel", "")).fragments[0].data._appcontext_hotel.totalElements).toBe(2);
  });

  test("a selector the caller does not have, or none, answers no options", async () => {
    for (const field of ["ledger", "nothing"]) {
      const answer = JSON.stringify(await search(field, ""));
      expect(answer).toContain("is not a context selector");
      expect(answer).not.toContain("Secret");
    }
  });
});
