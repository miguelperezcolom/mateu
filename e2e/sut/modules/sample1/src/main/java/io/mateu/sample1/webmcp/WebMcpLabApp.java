package io.mateu.sample1.webmcp;

import io.mateu.uidl.annotations.App;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.fluent.AppVariant;

/**
 * An app that offers the browser's AI agent its tools (WebMCP, {@code @App(webMcp = true)}): backs
 * e2e/webmcp-probe.mjs, which plays the browser with a stand-in {@code document.modelContext} on
 * every web renderer (a person form to type into and save, another page to navigate to).
 */
@UI("/webmcp-lab")
@Title("WebMCP lab")
@App(value = AppVariant.MENU_ON_TOP, webMcp = true)
public class WebMcpLabApp {

  @Menu WebMcpPersonForm person;

  @Menu WebMcpOtherPage other;
}
