package io.mateu.sample1.webmcp;

import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.Title;

/** Where the agent's mateu_navigate goes. */
@Title("Other page")
@ReadOnly
public class WebMcpOtherPage {
  public String note = "Reached through the menu";
}
