package com.example.roles;

import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Message;

@UI("/admin-panel")
@AdminPage
public class AdminPanel {

  String note = "for administrators";

  @Button
  Message purge() {
    return new Message("Purged");
  }
}
