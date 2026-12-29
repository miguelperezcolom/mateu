// Use the same catalogue keys for the title, required name and greeting button.
import { button, label, Message, required, title, ui } from "@mateu-io/server";

@ui("i18n")
@title("${i18n.explorer.i18n.title}")
export class Greeting {
  @required() @label("${i18n.explorer.i18n.name}") name = "";

  @button("${i18n.explorer.i18n.greet}")
  greet() { return new Message("👋 " + this.name); }
}
