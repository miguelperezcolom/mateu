// What a client may learn through a listing query about a column it may not read (@eyesOnly):
// nothing. The default text search matches only the cells the caller sees (Java's CrudStore
// searched toString() too, which printed every field), and the sort field names a field of the
// row the caller sees — never a method to run, never a restricted column under another spelling
// (Java's CrudStore.readProperty). This port was not affected by either; the tests pin it.
import { beforeEach, describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest, type CallerIdentity } from "../src/core/request.js";
import { Crud, eyesOnly, ui } from "../src/index.js";

const CALLS: string[] = [];

class Employee {
  id = "";
  name = "";
  @eyesOnly({ roles: ["hr"] }) salary = 0;
  archive(): string {
    CALLS.push("archive " + this.id);
    return this.id;
  }
  toString(): string {
    return `Employee(${this.id}, ${this.name}, ${this.salary})`;
  }
}

const ALL = [
  Object.assign(new Employee(), { id: "1", name: "Ada", salary: 91234 }),
  Object.assign(new Employee(), { id: "2", name: "Bob", salary: 50 }),
  Object.assign(new Employee(), { id: "3", name: "Cy", salary: 70000 }),
];

@ui("/restricted/employees")
class Employees extends Crud(Employee) {
  fetch(): Employee[] {
    return [...ALL];
  }
  get(id: string): Employee | undefined {
    return ALL.find((e) => e.id === id);
  }
  save(): void {}
  delete(): void {}
}

const handler = createSyncHandler(new MateuRegistry([Employees]), { logger: { warn() {}, error() {}, info() {} } as never });
const HR: CallerIdentity = { name: "h", roles: ["hr"] };
const search = async (identity: CallerIdentity | null, componentState: Record<string, unknown>) => {
  const inc = await withRequest({ identity }, () => handler.handle({ serverSideType: "Employees", route: "/restricted/employees", consumedRoute: "/restricted/employees", actionId: "search", componentState }));
  const data = (inc.fragments as { data?: { crud?: { page?: { content?: { id: string }[] } } } }[])[0]!.data!.crud!.page!.content!;
  return data.map((r) => r.id);
};

beforeEach(() => {
  CALLS.length = 0;
});

describe("a listing query tells nothing about a restricted column", () => {
  test("the text search does not match a restricted value", async () => {
    expect(await search(null, { searchText: "91234" })).toEqual([]);
    expect(await search(HR, { searchText: "91234" })).toEqual(["1"]);
    expect(await search(null, { searchText: "ada" })).toEqual(["1"]);
  });

  test.each(["salary", "Salary", "getSalary", "SALARY"])("sorting by %s does not order the rows by the restricted column", async (field) => {
    expect(await search(null, { sort: [{ field, direction: "ascending" }] })).toEqual(["1", "2", "3"]);
    expect(await search(null, { sort: [{ fieldId: field, direction: "descending" }] })).toEqual(["1", "2", "3"]);
  });

  test("a caller who may read the column sorts by it", async () => {
    expect(await search(HR, { sort: [{ field: "salary", direction: "ascending" }] })).toEqual(["2", "3", "1"]);
  });

  test.each(["archive", "toString", "constructor", "__proto__"])("a sort field naming %s runs no method of the row", async (field) => {
    expect(await search(null, { sort: [{ field, direction: "ascending" }] })).toEqual(["1", "2", "3"]);
    expect(CALLS).toEqual([]);
  });
});
