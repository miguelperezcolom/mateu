// What the cases added in Java (ports 4): a listing class that scrolls without end, a component that a rule hides,
// the option a context selector starts with, a Kanban column's limit and the Code viewer.
import { describe, expect, test } from "vitest";
import {
  action, app, appContext, Button, Code, createSyncHandler, FormField, hidden, Kanban, Listing, MateuRegistry, Text, ui, VerticalLayout,
} from "../src/index.js";
import { mapYamlNode } from "../src/core/yaml.js";
import { Mapper } from "../src/core/mapper/mapper.js";

type Json = Record<string, any>;

class Row {
  id = "";
  name = "";
}

const rows = () => [Object.assign(new Row(), { id: "1" })];

@ui("c5-plain")
class Plain extends Listing(Row) {
  search() {
    return rows();
  }
}

@ui("c5-feed")
class Feed extends Listing(Row) {
  search() {
    return rows();
  }
  override infiniteScrolling() {
    return true;
  }
}

@ui("c5-asks")
class Asks extends Listing(Row) {
  search() {
    return rows();
  }
  override searchesOnOpening() {
    return false;
  }
}

@ui("c5-opens")
class Opens extends Listing(Row) {
  search() {
    return rows();
  }
  view() {
    return new Row();
  }
  override infiniteScrolling() {
    return true;
  }
  override bulkBar() {
    return true;
  }
  override searchesOnOpening() {
    return false;
  }
}

enum City {
  palma = "palma",
  madrid = "madrid",
}

@ui("c5-app")
@app("Selectors")
class Selectors {
  @appContext("City", City, "madrid") city() {
    return City.madrid;
  }
  @appContext("Other", City) other() {
    return City.palma;
  }
}

const SOURCE = 'if (a) {\n\tb = "${state.x} <b>";\n}\n';

@ui("c5-code")
class CodePage {
  show = false;
  @hidden("!state.show") ruled = new Text({ text: "ruled content" });
  plain = new Text({ text: "plain content" });
  file = new Code({ id: "file", code: SOURCE, before: "", fileName: "A.java", lineNumbers: false, lineActionId: "comment" });
  bare = new Code({ firstLine: 1 });
  board = new Kanban({ columns: [{ id: "a", title: "A", limit: 5 }, { id: "b", title: "B" }] });
  @action() comment() {}
}

const wire = async (cls: Function, route: string): Promise<Json> => {
  const handler = createSyncHandler(new MateuRegistry([Plain, Feed, Asks, Opens, Selectors, CodePage]));
  return (await handler.handle({ route, consumedRoute: route.split("/")[1] ?? "", actionId: "", serverSideType: cls.name, componentState: {} } as never)) as unknown as Json;
};

function walk(node: unknown, out: Json[] = []): Json[] {
  if (Array.isArray(node)) for (const x of node) walk(x, out);
  else if (node && typeof node === "object") {
    out.push(node as Json);
    for (const x of Object.values(node)) walk(x, out);
  }
  return out;
}

const crudOf = (answer: Json) => walk(answer).find((n) => n["type"] === "Crud")!;
const opening = (answer: Json) => walk(answer).filter((n) => n["type"] === "OnLoad" && n["actionId"] === "search");

describe("cases 4", () => {
  test("a listing class scrolls without end when it says so", async () => {
    expect(crudOf(await wire(Plain, "/c5-plain"))["infiniteScrolling"]).toBeFalsy();
    expect(crudOf(await wire(Feed, "/c5-feed"))["infiniteScrolling"]).toBe(true);
  });

  test("a listing that waits for the query does not search as it opens, navigable or not", async () => {
    expect(opening(await wire(Plain, "/c5-plain"))).toHaveLength(1);
    expect(opening(await wire(Asks, "/c5-asks"))).toHaveLength(0);
    const opens = await wire(Opens, "/c5-opens");
    expect(opening(opens)).toHaveLength(0);
    expect(crudOf(opens)["infiniteScrolling"]).toBe(true);
    expect(crudOf(opens)["bulkBar"]).toBe(true);
  });

  test("a component with a rule carries the name the rule says", async () => {
    const answer = await wire(CodePage, "/c5-code");
    const ids = walk(answer).filter((n) => n["metadata"]?.["type"] === "CustomField").map((n) => n["id"]);
    expect(ids.slice(0, 2)).toEqual(["ruled", "fieldId"]);
  });

  test("a context selector says its default only when it has one", async () => {
    const selectors = walk(await wire(Selectors, "/c5-app")).find((n) => n["contextSelectors"])!["contextSelectors"];
    expect(selectors[0]["defaultValue"]).toBe("madrid");
    expect("defaultValue" in selectors[1]).toBe(false);
  });

  test("the code travels untouched, says only what it has to, and its line action is advertised", async () => {
    const answer = await wire(CodePage, "/c5-code");
    const codes = walk(answer).filter((n) => n["type"] === "Code");
    expect(codes).toEqual([
      { type: "Code", code: SOURCE, before: "", fileName: "A.java", lineActionId: "comment" },
      { type: "Code", code: "" },
    ]);
    expect(answer["fragments"][0]["component"]["actions"].map((a: Json) => a["id"])).toContain("comment");
    const columns = walk(answer).find((n) => n["type"] === "Kanban")!["columns"];
    expect(columns[0]["limit"]).toBe(5);
    expect("limit" in columns[1]).toBe(false);
  });
});

// a form under a line of the code: its field is the page's and its button runs an action of the page
@ui("c5-review")
class ReviewPage {
  comment = "";
  said = "";

  component() {
    return new Code({
      code: "a",
      before: "b",
      sideBySide: true,
      notes: [{ line: 1, content: new VerticalLayout({ content: [new FormField({ fieldId: "comment", dataType: "string" }), new Button({ label: "Say", actionId: "say" }), new Text({ text: this.said })] }) }],
    });
  }

  @action() say() {
    this.said = `Said: ${this.comment}`;
    return this;
  }
}

describe("code review", () => {
  test("a note holds a form whose field and action are the page's", async () => {
    const handler = createSyncHandler(new MateuRegistry([ReviewPage]));
    const run = async (actionId: string, componentState: Json) =>
      (await handler.handle({ route: "/c5-review", consumedRoute: "c5-review", actionId, serverSideType: ReviewPage.name, componentState } as never)) as unknown as Json;
    const first = await run("", {});
    const code = walk(first).find((n) => n["type"] === "Code")!;
    expect(code["sideBySide"]).toBe(true);
    expect(code["notes"][0]["line"]).toBe(1);
    expect("endLine" in code["notes"][0]).toBe(false);
    expect(walk(code["notes"]).filter((n) => n["type"] === "FormField").map((n) => n["fieldId"])).toEqual(["comment"]);
    expect(first["fragments"][0]["component"]["actions"].map((a: Json) => a["id"])).toContain("say");
    const answer = await run("say", { comment: "Why?" });
    expect(walk(answer).some((n) => n["text"] === "Said: Why?")).toBe(true);
  });
});

describe("code review in YAML", () => {
  test("a note of a `type: Code` holds a component", () => {
    const mapper = new Mapper({});
    const dto = mapYamlNode(mapper, { type: "Code", before: "a", code: "b", sideBySide: true, notes: [{ line: 1, endLine: 1, side: "before", content: { type: "Text", text: "why" } }] }) as unknown as Json;
    expect(dto["metadata"]["notes"]).toEqual([{ line: 1, side: "before", content: expect.objectContaining({ metadata: expect.objectContaining({ text: "why" }) }) }]);
  });
});
