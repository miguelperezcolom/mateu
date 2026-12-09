package io.mateu.uidl.data;

/** How an action was set off, as the client tells it ({@link ActionOrigin#trigger()}). */
public enum ActionTrigger {
  /** The user clicked or tapped a control. */
  click,
  /** A keyboard shortcut ({@code @Action(shortcut)}, a tab or row shortcut, an access key). */
  shortcut,
  /** A declared trigger ran it: OnLoad, OnValueChange, AutoSave… */
  trigger,
  /** A custom event it is subscribed to ({@code @SubscribeTo}) or a command dispatched it. */
  event,
  /** An AI agent operating the screen (MCP). */
  agent,
  /** The client itself, with nobody pressing anything (a refresh, a retry, a keep-alive). */
  system,
  /** The client did not say (an older client, or a request built by hand). */
  unknown
}
