// The host supplies the news and tips or shows their fallbacks.
import { contentSlot, readOnly, title, ui } from "@mateu-io/server";

@ui("content-slots")
@title("Content slots")
export class ContentSlots {
  @readOnly() screen = "A screen with two content slots";
  @contentSlot({ key: "explorer.distributed.news", fallback: "No news today (the content service did not answer)", timeoutMs: 500 }) news = "";
  @contentSlot({ key: "explorer.distributed.tips", fallback: "Tip: the content service is slow today — this is the slot's fallback", timeoutMs: 500 }) tips = "";
}
