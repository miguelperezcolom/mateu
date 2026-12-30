// CSV / Excel export of lists and cruds (Java's ExportActionRunner, DefaultCsvExporter): the file holds what the
// filtered list shows this caller, and only a list that offers an export answers one.
import { describe, expect, test } from "vitest";
import { createSyncHandler, type HandlerOptions } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest, type CallerIdentity } from "../src/core/request.js";
import { Crud, eyesOnly, hidden, label, Listing, ListingExporter, typeName, ui, type ListingExport, type SearchRequest } from "../src/index.js";

type J = Record<string, any>;

class Guest {
  id = "";
  name = "";
  @label("Nights booked") nights = 0;
  @hidden() secretNote = "h";
  @eyesOnly({ roles: ["boss"] }) rate = 0;
  born: Date = new Date(1990, 0, 2);
}

const guests = (): Guest[] =>
  [
    { id: "1", name: "=cmd()", nights: -2, rate: 90 },
    { id: "2", name: 'Ann "Bo", Lee', nights: 3, rate: 120 },
    { id: "3", name: "Zoe", nights: 4, rate: 80 },
  ].map((g) => Object.assign(new Guest(), g));

@ui("guests")
class Guests extends Crud(Guest) {
  fetch() {
    return guests();
  }
  get(key: string) {
    return guests().find((g) => g.id === key);
  }
  save() {}
  delete() {}
  override csvExportable() {
    return true;
  }
  override excelExportable() {
    return true;
  }
}

const asked: SearchRequest[] = [];

@ui("list")
class GuestList extends Listing(Guest, { searchable: true }) {
  search(request: SearchRequest) {
    asked.push(request);
    return guests();
  }
  override csvExportable() {
    return true;
  }
  override pdfExportable() {
    return true;
  }
}

@ui("closed")
class NoExport extends Listing(Guest) {
  search() {
    return guests();
  }
}

class Sheets extends ListingExporter {
  readonly format = "excel";
  export(e: ListingExport) {
    return { content: Buffer.from(`${e.title}|${e.columns.map((c) => c.id).join(",")}|${e.rows.length}|${e.searchText}`), filename: "guests.xlsx" };
  }
}

async function send(cls: Function, actionId: string, state: J = {}, identity?: CallerIdentity, options: HandlerOptions = {}, extra: Function[] = []): Promise<J> {
  const handler = createSyncHandler(new MateuRegistry([Guests, GuestList, NoExport, ...extra]), options);
  const rq = { serverSideType: typeName(cls), route: cls === Guests ? "guests" : "list", actionId: actionId, componentState: state };
  return withRequest({ identity: identity ?? null }, () => handler.handle(rq)) as Promise<J>;
}

const file = (inc: J) => Buffer.from(inc.commands[0].data.base64Content, "base64").toString("utf8");
const text = (inc: J) => JSON.stringify(inc);

describe("listing exports", () => {
  test("csv: the filtered rows, the visible columns, formulas neutralised", async () => {
    const inc = await send(Guests, "export-csv");
    expect(inc.commands[0]).toMatchObject({ type: "DownloadFile", data: { filename: "export.csv", mimeType: "text/csv" } });
    expect(file(inc)).toBe('Id,Name,Nights booked,Born\n1,\'=cmd(),-2,1990-01-02\n2,"Ann ""Bo"", Lee",3,1990-01-02\n3,Zoe,4,1990-01-02\n');
  });

  test("the search of the list on screen narrows the file; a caller sees the columns they may read", async () => {
    expect(file(await send(Guests, "export-csv", { searchText: "zoe", size: 1 }))).toBe("Id,Name,Nights booked,Born\n3,Zoe,4,1990-01-02\n");
    expect(file(await send(Guests, "export-csv", { searchText: "zoe" }, { name: "b", roles: ["boss"] }))).toContain("Rate");
  });

  test("a listing is asked for the whole result with its search text", async () => {
    asked.length = 0;
    await send(GuestList, "export-csv", { searchText: "an", page: 3, size: 2 });
    expect(asked).toEqual([{ searchText: "an", filters: null, pageable: { page: 0, size: 10000, sort: [] } }]);
  });

  test("Excel is offered only with an exporter, which writes it", async () => {
    const buttons = async (extra: Function[]) => text(await send(Guests, "", {}, undefined, {}, extra));
    expect(await buttons([])).toContain("export-csv");
    expect(await buttons([])).not.toContain("Export Excel");
    expect(await buttons([Sheets])).toContain("Export Excel");
    const inc = await send(Guests, "export-excel", {}, undefined, {}, [Sheets]);
    expect(inc.commands[0].data.filename).toBe("guests.xlsx");
    expect(file(inc)).toBe("Guests|id,name,nights,born|3|");
    await expect(send(Guests, "export-excel")).rejects.toThrow("This application has no exporter for that format.");
  });

  test("refused where the list does not offer it", async () => {
    await expect(send(NoExport, "export-csv")).rejects.toThrow(/does not offer this export/);
    expect(text(await send(NoExport, ""))).not.toContain("export-csv");
  });
});
