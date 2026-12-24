package io.mateu.uidl.reflection;

import java.util.Set;

/**
 * What the definition files of an application keep from some of its users, for who only knows the
 * classes: the engine answers, and without it no file says anything.
 */
public final class RestrictedByFile {

  /** The engine's answers. */
  public interface Files {
    /** The fields of {@code type} that some file shows only to some callers. */
    Set<String> hiddenOf(Class<?> type);

    /** Whether something in {@code type}, or in an object it holds, is only for some callers. */
    boolean restricts(Class<?> type);
  }

  private static final Files NONE =
      new Files() {
        @Override
        public Set<String> hiddenOf(Class<?> type) {
          return Set.of();
        }

        @Override
        public boolean restricts(Class<?> type) {
          return false;
        }
      };

  private static volatile Files files = NONE;

  private RestrictedByFile() {}

  public static void answeredBy(Files engine) {
    files = engine == null ? NONE : engine;
  }

  public static Files files() {
    return files;
  }
}
