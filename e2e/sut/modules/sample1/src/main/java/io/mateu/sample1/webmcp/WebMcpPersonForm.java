package io.mateu.sample1.webmcp;

import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.data.Message;
import jakarta.validation.constraints.NotEmpty;

/** The form the agent fills in and saves through WebMCP's tools. */
@Title("Person")
public class WebMcpPersonForm {

  @NotEmpty public String name;

  public int age;

  @Button
  public Message save() {
    return new Message("Saved " + name + ", " + age);
  }
}
