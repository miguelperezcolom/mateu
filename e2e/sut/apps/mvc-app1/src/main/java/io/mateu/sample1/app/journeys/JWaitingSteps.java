package io.mateu.sample1.app.journeys;

import io.mateu.uidl.UserFacingException;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.fluent.Action;
import io.mateu.uidl.fluent.ActionSupplier;
import io.mateu.uidl.fluent.Step;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;

/**
 * A button whose steps wait for a server action: saved, it goes on with what the answer left (the
 * lines still pending); refused, it runs what was declared for an error and stays.
 */
@UI("/j/waiting-steps")
@Title("Waiting steps")
public class JWaitingSteps implements ActionSupplier {

  public String customer = "";

  public int lines;

  @ReadOnly public int pending;

  @ReadOnly public String outcome = "";

  @Button
  public void saveAndContinue() {
    throw new IllegalStateException("the steps run in the browser");
  }

  public JWaitingSteps save() throws InterruptedException {
    Thread.sleep(600);
    if (customer == null || customer.isBlank()) {
      throw new UserFacingException("Who is the customer?");
    }
    pending = lines;
    return this;
  }

  public JWaitingSteps refused() {
    outcome = "Refused";
    return this;
  }

  public JWaitingSteps stillPending() {
    outcome = "Pending " + pending;
    return this;
  }

  @Override
  public List<Action> actions(HttpRequest httpRequest) {
    return List.of(
        Action.builder()
            .id("saveAndContinue")
            .steps(
                List.of(
                    new Step.RunAction("save")
                        .withOnSuccess(
                            new Step.RunAction("stillPending").when("state.pending > 0"),
                            new Step.Navigate("/fluent-counter").when("state.pending == 0"))
                        .withOnError(new Step.RunAction("refused"))))
            .build(),
        Action.builder().id("save").build(),
        Action.builder().id("refused").build(),
        Action.builder().id("stillPending").build());
  }
}
