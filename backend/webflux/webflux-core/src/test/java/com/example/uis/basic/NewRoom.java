package com.example.uis.basic;

import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;

/** A literal path next to {@link RoomPage}: it wins. */
@UI("/rooms/new")
@Title("A new room")
public class NewRoom {

  public String name = "";
}
