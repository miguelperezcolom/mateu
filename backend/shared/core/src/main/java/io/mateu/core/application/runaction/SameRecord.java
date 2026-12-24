package io.mateu.core.application.runaction;

import io.mateu.core.infra.declarative.orchestrators.crud.ClientWritableFields;
import io.mateu.dtos.ComponentDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;

/**
 * Whether an action's answer is of the record its request was of. A field that loads after the page
 * and comes back empty was cleared by the action when it is; when it is another record's, or nobody
 * can tell, it is only a value that has not arrived.
 *
 * <p>Only an identity says it: the {@code @PrimaryKey}, a field called {@code id}, or {@link
 * Identifiable#id()}. Never the first field of a class that declares none: it may be the same in
 * two records.
 */
public final class SameRecord {

  private static final String ATTRIBUTE = "_mateuSameRecord";

  private SameRecord() {}

  /** The identity of {@code page}, as text; null when it has none, or none yet. */
  public static String identityOf(Object page) {
    if (page == null) {
      return null;
    }
    Object id = null;
    try {
      var name = ClientWritableFields.declaredIdOf(page.getClass());
      if (name != null) {
        var field =
            io.mateu.core.infra.reflection.read.FieldByNameProvider.getFieldByName(
                page.getClass(), name);
        field.setAccessible(true);
        id = field.get(page);
      } else if (page instanceof Identifiable known) {
        id = known.id();
      }
    } catch (ReflectiveOperationException | RuntimeException unreadable) {
      return null; // whoever cannot say does not vouch
    }
    return id == null || String.valueOf(id).isBlank() ? null : String.valueOf(id);
  }

  /**
   * The action ran on {@code page}, whose identity was {@code before}, and answered {@code
   * answered}: null for its state.
   */
  public static void ran(Object page, String before, Object answered, HttpRequest httpRequest) {
    Boolean same = null;
    if (answered == null || answered == page) {
      var after = identityOf(page);
      same = before == null || after == null ? null : before.equals(after);
    } else if (answered.getClass().equals(page.getClass())) {
      same = false;
    }
    if (same != null && httpRequest != null) {
      httpRequest.setAttribute(ATTRIBUTE, new Said(page, same));
    }
  }

  private record Said(Object page, boolean same) {}

  /** {@code increment}, saying it, when the view it draws or stays has a part that loads. */
  static UIIncrementDto apply(UIIncrementDto increment, RunActionCommand command) {
    var httpRequest = command.httpRequest();
    if (httpRequest == null
        || !(httpRequest.getAttribute(ATTRIBUTE) instanceof Said said)
        || increment == null
        || increment.fragments() == null
        || !LoadFallback.loadsLater(httpRequest)) {
      return increment;
    }
    var ofThePage =
        increment.fragments().stream()
            .filter(fragment -> fragment != null && fragment.state() != null)
            .toList();
    if (ofThePage.size() != 1) {
      return increment; // nobody says which one is the page's
    }
    var loads =
        ofThePage.get(0).component() == null
            ? DeclaredLoads.any(said.page().getClass(), httpRequest) == DeclaredLoads.YES
            : hasPart(ofThePage.get(0).component(), command);
    return !loads
        ? increment
        : increment.withFragments(
            increment.fragments().stream()
                .map(one -> one == ofThePage.get(0) ? one.withSameRecord(said.same()) : one)
                .toList());
  }

  private static boolean hasPart(ComponentDto component, RunActionCommand command) {
    return DrawnLoads.in(
            UIIncrementDto.builder()
                .fragments(
                    java.util.List.of(
                        io.mateu.dtos.UIFragmentDto.builder().component(component).build()))
                .build(),
            command.httpRequest())
        .hasParts();
  }
}
