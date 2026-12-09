import { action, button, LongTask, Message, title, ui } from "../../src/index.js";

@ui("/hello")
@title("Hello")
export class HelloForm {
  name = "Ada";

  @button()
  greet(): Message {
    return new Message(`Hello ${this.name}`);
  }

  @button()
  importAll() {
    return LongTask.create("Importing").run(async function* (p) {
      for (let i = 1; i <= 3; i++) {
        await new Promise((r) => setTimeout(r, 2));
        yield p.step(`Row ${i}`, { done: i, total: 3 });
      }
    });
  }

  @action()
  explode(): never {
    throw new Error("database is down at db-01");
  }
}

export const SYNC_BODY = JSON.stringify({ route: "/hello", consumedRoute: "", actionId: "", componentState: {} });

export const TASK_BODY = JSON.stringify({ route: "/hello", consumedRoute: "", actionId: "importAll", serverSideType: "HelloForm", componentState: {} });
