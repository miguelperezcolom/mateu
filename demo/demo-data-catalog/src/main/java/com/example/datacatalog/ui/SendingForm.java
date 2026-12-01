package com.example.datacatalog.ui;

import com.example.datacatalog.Catalog;
import com.example.datacatalog.Catalog.Settings;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.data.UICommand;
import java.util.List;

/** The drawer behind "Edit" on Used for sending / Used for testing. */
@Title("")
public class SendingForm {

  @Hidden String id;

  @Label("Used for sending")
  boolean usedForSending;

  @Label("Used for testing")
  boolean usedForTesting;

  public SendingForm() {}

  SendingForm(String id) {
    this.id = id;
    var s = Catalog.settings(id);
    usedForSending = s.usedForSending();
    usedForTesting = s.usedForTesting();
  }

  @Button
  Object save() {
    var s = Catalog.settings(id);
    Catalog.saveSettings(
        id, new Settings(s.created(), usedForSending, usedForTesting, s.retention()));
    return List.of(UICommand.closeModal(MoveForm.MOVED));
  }
}
