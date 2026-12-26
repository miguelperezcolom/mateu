package io.mateu.core.domain.out;

import java.util.regex.Pattern;

/**
 * Whether a renderer loads parts of a page after it: it says so with {@code loads/1} in the header
 * that names it ({@link FlowRenderers#HEADER}), once its own port can.
 */
public final class LoadRenderers {

  private static final Pattern TOKEN = Pattern.compile("(?:^|\\s)loads/[1-9]\\d*(?=\\s|$)");

  private LoadRenderers() {}

  public static boolean loadsLater(String headerValue) {
    return headerValue != null && TOKEN.matcher(headerValue).find();
  }
}
