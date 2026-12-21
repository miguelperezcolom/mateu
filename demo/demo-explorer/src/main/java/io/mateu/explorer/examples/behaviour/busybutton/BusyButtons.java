package io.mateu.explorer.examples.behaviour.busybutton;

import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.Help;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.data.Message;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * The busy button: while an action runs, the button you pressed shows a spinner inside it — and,
 * with {@code @Action(busyLabel)}, what it is doing — keeps its width, and the rest of the screen
 * stays usable. None of it needs code in the app beyond the optional label.
 */
@Title("Busy buttons")
public class BusyButtons {

  @Help("How long the slow actions take on the server")
  Integer delaySeconds = 3;

  @Help("Keep typing here while a button is busy: the screen is not frozen")
  String notes = "";

  static final AtomicInteger PINGS = new AtomicInteger();

  /** A busy label: the button says "Saving…" beside its spinner while the save runs. */
  @Button
  @Action(busyLabel = "Saving…")
  Message saveChanges() throws InterruptedException {
    sleep();
    return Message.success("Saved");
  }

  /** No busy label: the button keeps its own label beside the spinner. */
  @Button
  Message publish() throws InterruptedException {
    sleep();
    return Message.success("Published");
  }

  /** A busy label longer than the label: the button keeps its width and the text is cut short. */
  @Button
  @Action(busyLabel = "Preparing the report, this can take a while…")
  Message export() throws InterruptedException {
    sleep();
    return Message.success("Report ready");
  }

  /** Answers at once — press it while another button is busy. */
  @Button
  Message ping() {
    return Message.success("Pong #" + PINGS.incrementAndGet() + " — the screen stayed usable");
  }

  private void sleep() throws InterruptedException {
    Thread.sleep(Math.max(0, delaySeconds == null ? 0 : delaySeconds) * 1000L);
  }
}
