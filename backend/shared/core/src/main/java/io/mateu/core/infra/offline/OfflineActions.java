package io.mateu.core.infra.offline;

import java.time.Duration;
import java.util.regex.Pattern;

/** The reserved app-level actions of offline operation and the keys their answers use. */
public final class OfflineActions {

  public static final String PREFIX = "_offline-";
  public static final String MANIFEST = PREFIX + "manifest";
  public static final String PACK = PREFIX + "pack";
  public static final String PULL = PREFIX + "pull";
  public static final String PUSH = PREFIX + "push";
  public static final String UPLOAD_TICKET = PREFIX + "upload-ticket";

  public static final String MANIFEST_KEY = "_offline_manifest";
  public static final String PACK_KEY = "_offline_pack";
  public static final String PULL_KEY = "_offline_pull";
  public static final String PUSH_KEY = "_offline_push";
  public static final String UPLOAD_TICKET_KEY = "_offline_upload_ticket";

  /** The value a device's file field holds until the file is uploaded at sync time. */
  public static final String LOCAL_FILE_SCHEME = "mateu-local-file:";

  private static final Pattern SHORT = Pattern.compile("(\\d+)\\s*([dhms])");

  private OfflineActions() {}

  /** Whether {@code actionId} is one of the offline actions. */
  public static boolean isOfflineAction(String actionId) {
    return MANIFEST.equals(actionId)
        || PACK.equals(actionId)
        || PULL.equals(actionId)
        || PUSH.equals(actionId)
        || UPLOAD_TICKET.equals(actionId);
  }

  /**
   * A {@code keepFor} in seconds: an ISO-8601 duration ({@code PT12H}, {@code P7D}) or a short form
   * ({@code 7d}, {@code 12h}, {@code 30m}, {@code 45s}); null when blank or unreadable (no limit).
   */
  public static Long seconds(String keepFor) {
    if (keepFor == null || keepFor.isBlank()) {
      return null;
    }
    var text = keepFor.trim();
    var shortForm = SHORT.matcher(text.toLowerCase());
    if (shortForm.matches()) {
      long n = Long.parseLong(shortForm.group(1));
      return switch (shortForm.group(2)) {
        case "d" -> n * 86400;
        case "h" -> n * 3600;
        case "m" -> n * 60;
        default -> n;
      };
    }
    try {
      return Duration.parse(text.toUpperCase()).getSeconds();
    } catch (RuntimeException e) {
      return null;
    }
  }
}
