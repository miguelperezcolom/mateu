package com.example.uis.basic;

import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Message;

/** A UI whose path has a parameter. */
@UI("/rooms/:id")
@Title("One room")
public class RoomPage {

  public String id;

  @Button
  public Message open() {
    return new Message("opened room " + id);
  }
}
