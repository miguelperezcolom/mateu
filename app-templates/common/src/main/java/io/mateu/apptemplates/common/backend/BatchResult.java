package io.mateu.apptemplates.common.backend;

import java.util.List;

/**
 * What a selection action answers: each record either succeeded or failed with a reason. A partial
 * success is not an error — a bulk retry over 40 runs where 3 refuse is still a 200.
 */
public record BatchResult(List<String> succeeded, List<Failure> failed, String message) {

  public record Failure(String id, String reason) {}

  public BatchResult {
    succeeded = succeeded == null ? List.of() : List.copyOf(succeeded);
    failed = failed == null ? List.of() : List.copyOf(failed);
  }

  /** "3 done · 1 failed: R-17 (already finished)" — what the UI toasts. */
  public String summary(String verb) {
    if (message != null && !message.isBlank()) {
      return message;
    }
    var text = new StringBuilder(succeeded.size() + " " + verb);
    if (!failed.isEmpty()) {
      text.append(" · ").append(failed.size()).append(" failed: ");
      text.append(
          String.join(
              ", ", failed.stream().limit(3).map(f -> f.id() + " (" + f.reason() + ")").toList()));
      if (failed.size() > 3) {
        text.append("…");
      }
    }
    return text.toString();
  }
}
