package io.mateu.explorer.examples.components.formlayout;

import io.mateu.uidl.annotations.FormLayout;
import io.mateu.uidl.annotations.Title;

/** Two columns keep the guest and room side by side. */
@Title("Registration")
@FormLayout(columns = 2)
public class DeclaredGuestFields {

  public String guest = "Ada Lovelace";

  public String room = "102";
}
