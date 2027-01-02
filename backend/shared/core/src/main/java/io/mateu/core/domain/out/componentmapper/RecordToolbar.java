package io.mateu.core.domain.out.componentmapper;

import io.mateu.uidl.fluent.UserTrigger;
import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.annotation.Annotation;
import java.lang.reflect.Method;
import java.util.List;
import java.util.function.Function;
import java.util.function.Predicate;

/**
 * The toolbar of a record drawn by a crud, built by the page's own button builder ({@link
 * PageButtonsBuilder}): a record opened from a listing keeps the order, the groups and the split
 * buttons it has when it is routed on its own.
 */
@io.mateu.uidl.annotations.Internal
public final class RecordToolbar {

  /**
   * Whose methods make buttons: those of {@code instance} marked with {@code marker}, dispatched as
   * {@code actionId} says; only those {@code which} accepts.
   */
  public record Source(
      Object instance,
      Class<? extends Annotation> marker,
      Function<Method, String> actionId,
      Predicate<Method> which) {

    public Source(
        Object instance, Class<? extends Annotation> marker, Function<Method, String> actionId) {
      this(instance, marker, actionId, method -> true);
    }
  }

  /** The buttons of every source, in one order and with their groups shared. */
  public static List<UserTrigger> of(List<Source> sources, HttpRequest httpRequest) {
    return PageButtonsBuilder.toolbarOf(sources, httpRequest);
  }

  private RecordToolbar() {}
}
