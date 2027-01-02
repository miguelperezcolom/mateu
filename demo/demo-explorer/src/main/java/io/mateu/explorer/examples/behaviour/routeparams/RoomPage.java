package io.mateu.explorer.examples.behaviour.routeparams;

import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;

/**
 * A page with a parameter in its own address, outside any app: {@code .../rooms/305} is this page
 * with {@code id} = "305", and so are its deep link and its actions.
 */
@UI("/x/behaviour/route-params/rooms/:id")
@Title("A room")
public class RoomPage {

  @ReadOnly String id;
}
