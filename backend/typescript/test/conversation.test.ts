// `MessageList` as a whole conversation, and an action that streams the view, then only the state, then the
// view (the assistant of the manual).
import { describe, expect, test } from "vitest";
import {
  action, createSyncHandler, listOf, MateuRegistry, MessageInput, MessageList, State, ui,
  type ActionRequest,
} from "../src/index.js";
import { MateuHttp } from "../src/http/server.js";
import { Mapper } from "../src/core/mapper/mapper.js";
import { mapYamlNode } from "../src/core/yaml.js";
import { typeName } from "../src/core/registry.js";

type Json = Record<string, any>;

class Said {
  mine = false;
  text = "";
  constructor(init: Partial<Said> = {}) {
    Object.assign(this, init);
  }
}

const wait = () => new Promise((resolve) => setTimeout(resolve, 5));

@ui("assistant")
class Assistant {
  @listOf(Said) said: Said[] = [];
  answer = "";
  busy = false;

  component() {
    const items = this.said.map((s) => ({ mine: s.mine, userName: s.mine ? "You" : "Assistant", text: s.text }));
    if (this.busy) items.push({ userName: "Assistant", text: "${state.answer}", writing: true } as any);
    return new MessageList({
      items,
      emptyText: "Ask about a booking, a rate or a guest.",
      input: new MessageInput({ actionId: "send", placeholder: "Ask the assistant", busy: this.busy }),
    });
  }

  @action() async *send(request: ActionRequest) {
    this.said = [...this.said, new Said({ mine: true, text: String(request.parameters["message"]) })];
    this.answer = "";
    this.busy = true;
    yield this; // the question, and the answer's place
    for (const piece of ["There are ", "three rooms ", "left."]) {
      await wait();
      this.answer += piece;
      yield new State(this); // only the text: the page is not drawn again
    }
    this.said.push(new Said({ text: this.answer }));
    this.busy = false;
    yield this;
  }
}

const handler = () => createSyncHandler(new MateuRegistry([Assistant]));
const rq = (componentState: Json = {}, actionId = "send") =>
  ({ route: "assistant", serverSideType: typeName(Assistant), actionId, componentState, parameters: { message: "Any room?" } }) as never;

describe("a conversation", () => {
  test("the view, then only the state, then the view", async () => {
    const out = (await handler().handle(rq())) as unknown as Json; // the sync endpoint runs it to the end
    const fragments = out["fragments"] as Json[];
    expect(fragments.map((f) => f["action"])).toEqual(["Replace", "ReplaceKeepData", "ReplaceKeepData", "ReplaceKeepData", "Replace"]);
    for (const f of fragments.slice(1, 4)) expect(f["component"]).toBeUndefined();
    expect(fragments.slice(1, 4).map((f) => f["state"]["answer"])).toEqual(["There are ", "There are three rooms ", "There are three rooms left."]);
    expect(fragments[0]!["state"]["busy"]).toBe(true);
    expect(JSON.stringify(fragments[0]!["component"])).toContain("${state.answer}");
    expect(fragments[4]!["state"]["said"][1]["text"]).toBe("There are three rooms left.");
  });

  test("what was said is kept for the next message", async () => {
    const h = handler();
    const first = ((await h.handle(rq())) as unknown as Json)["fragments"].at(-1)["state"];
    const again = ((await h.handle(rq(JSON.parse(JSON.stringify(first))))) as unknown as Json)["fragments"].at(-1)["state"];
    expect(again["said"].map((s: Json) => s["text"])).toEqual(["Any room?", "There are three rooms left.", "Any room?", "There are three rooms left."]);
  });

  test("the SSE endpoint serves an increment at a time, and the view advertises the stream", async () => {
    const mateu = new MateuHttp([Assistant]);
    const headers = { "content-type": "application/json" };
    const out = await mateu.handle({ method: "POST", path: "/mateu/v3/sse/assistant", headers, body: JSON.stringify(rq()) });
    const events: Json[] = [];
    for await (const chunk of out.body as AsyncIterable<string>) events.push(JSON.parse(chunk.replace(/^data: /, "")));
    expect(events).toHaveLength(5);
    expect(events[1]!["fragments"][0]["action"]).toBe("ReplaceKeepData");
    const view = (await handler().handle(rq({}, ""))) as unknown as Json;
    expect(view["fragments"][0]["component"]["actions"]).toContainEqual(expect.objectContaining({ id: "send", sse: true }));
  });
});

describe("a conversation in YAML", () => {
  test("what a message holds is drawn, and the box travels as its metadata", () => {
    const wire = mapYamlNode(new Mapper(), {
      type: "MessageList",
      id: "talk",
      items: [{ text: "Hi", mine: false, content: [{ type: "Text", text: "A chart" }] }],
      input: { type: "MessageInput", actionId: "send", busy: false, placeholder: "Ask" },
    }) as unknown as Json;
    expect(wire["metadata"]).toEqual({
      type: "MessageList",
      items: [{ text: "Hi", content: [expect.objectContaining({ metadata: expect.objectContaining({ text: "A chart" }) })] }],
      input: { type: "MessageInput", actionId: "send", placeholder: "Ask" },
    });
  });
});
