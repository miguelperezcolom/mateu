// A crud's record page opened from a row (view / edit / new) carries what its record class declares
// about the frame: @toc(false) turns the section index off and @pageWidth names the width — mirrors
// Java's RecordPageTocSyncTest (3.0.22).
import { describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry, typeName } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { Crud, pageWidth, title, toc, ui } from "../src/index.js";

@toc(false)
@pageWidth("fullWidth")
class TocTicket {
  id = "";
  title = "";
}

const TICKETS = [Object.assign(new TocTicket(), { id: "1", title: "Printer on fire" })];

@ui("/toc-tickets")
@title("Tickets")
class TocTicketsCrud extends Crud(TocTicket) {
  fetch(): TocTicket[] {
    return TICKETS;
  }
  get(id: string): TocTicket | undefined {
    return TICKETS.find((t) => t.id === id);
  }
  save(): void {}
  delete(): void {}
}

type J = Record<string, any>;

function found(node: unknown, out: J[] = []): J[] {
  if (Array.isArray(node)) node.forEach((n) => found(n, out));
  else if (node && typeof node === "object") {
    const o = node as J;
    if (o["type"] === "ServerSide" && o["pageWidth"]) out.push({ pageWidth: o["pageWidth"] });
    if (o["metadata"]?.["type"] === "Page") out.push({ toc: o["metadata"]["toc"] });
    Object.values(o).forEach((v) => found(v, out));
  }
  return out;
}

describe("a record page opened from a row", () => {
  for (const route of ["/toc-tickets/1", "/toc-tickets/1/edit", "/toc-tickets/new"]) {
    test(`${route} keeps the record's @toc and @pageWidth`, async () => {
      const handler = createSyncHandler(new MateuRegistry([TocTicketsCrud]));
      const inc = JSON.parse(JSON.stringify(await withRequest({}, () => handler.handle({ route, serverSideType: typeName(TocTicketsCrud) }))));
      const all = found(inc);
      expect(all).toContainEqual({ toc: false });
      expect(all).toContainEqual({ pageWidth: "fullWidth" });
    });
  }
});
