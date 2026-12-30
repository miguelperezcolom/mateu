// The three fields keep HTML, Markdown and HTML source respectively.
import { title, ui, button, Message, stereotype } from "@mateu-io/server";

@ui("article")
@title("Article")
export class ArticleEditor {
  @stereotype("richText") body = "<p>Rooms with a <strong>sea view</strong> are booked first.</p>";
  @stereotype("markdown") summary = "**Two** nights, *half board*.\n\n- airport transfer\n- late check-out";
  @stereotype("html") footer = "<em>Prices include VAT.</em>";

  @button()
  save() { return Message.success("Body as stored: " + this.body); }
}
