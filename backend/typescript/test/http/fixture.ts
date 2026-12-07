import { action, button, Message, title, ui } from "../../src/index.js";

@ui("/hello")
@title("Hello")
export class HelloForm {
  name = "Ada";

  @button()
  greet(): Message {
    return new Message(`Hello ${this.name}`);
  }

  @action()
  explode(): never {
    throw new Error("database is down at db-01");
  }
}

export const SYNC_BODY = JSON.stringify({ route: "/hello", consumedRoute: "", actionId: "", componentState: {} });
