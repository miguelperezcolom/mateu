package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;
import io.mateu.uidl.interfaces.HttpRequest;

/**
 * The paging of a {@link MatrixGrid}'s date window: its {@code windowActionId} runs when the user
 * clicks « or », with {@code _direction} ({@code previous} / {@code next}) and the grid's {@code
 * windowStart} as {@code _windowStart}. The action answers with the page for the new window (the
 * ordinary refresh: return the page itself).
 */
@Experimental("matrix grid window paging (since 3.4)")
public final class MatrixWindow {

  /** The parameter that says which way the user paged: {@code previous} or {@code next}. */
  public static final String DIRECTION = "_direction";

  /** The parameter carrying the grid's {@code windowStart}. */
  public static final String START = "_windowStart";

  private MatrixWindow() {}

  /** -1 for « (previous), +1 for » (next), 0 when the request is not a window action. */
  public static int step(HttpRequest httpRequest) {
    var direction = parameter(httpRequest, DIRECTION);
    if ("previous".equals(direction)) {
      return -1;
    }
    if ("next".equals(direction)) {
      return 1;
    }
    return 0;
  }

  /** The window start the grid was drawn with ({@code windowStart}); null when it had none. */
  public static String start(HttpRequest httpRequest) {
    return parameter(httpRequest, START);
  }

  private static String parameter(HttpRequest httpRequest, String name) {
    var rq = httpRequest == null ? null : httpRequest.runActionRq();
    if (rq == null || rq.parameters() == null) {
      return null;
    }
    var value = rq.parameters().get(name);
    return value == null ? null : String.valueOf(value);
  }
}
