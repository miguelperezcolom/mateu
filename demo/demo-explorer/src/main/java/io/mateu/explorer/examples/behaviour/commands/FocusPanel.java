package io.mateu.explorer.examples.behaviour.commands;

import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.data.UICommand;

/** {@link UICommand#focus} sends the user to a field, by its name. */
@Title("Focus a field")
public class FocusPanel {

  String guest = "";
  String room = "";

  @Button
  @Label("Go to the room")
  UICommand goToRoom() {
    return UICommand.focus("room");
  }
}
