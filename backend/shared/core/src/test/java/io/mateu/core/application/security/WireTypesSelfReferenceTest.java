package io.mateu.core.application.security;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.uidl.annotations.Title;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * A self-referencing type variable ({@code M extends Builder<M>}, {@code E extends Enum<E>}, {@code
 * T extends Comparable<T>}) must not send the allowlist walk round in circles: a page whose field
 * types reached Jackson 3's {@code JsonMapper} (whose builder is {@code Builder<M extends
 * Builder<M>>}) answered every request with a StackOverflowError. And a page's service collaborator
 * is not a wire type: the walk does not descend into it.
 */
class WireTypesSelfReferenceTest {

  public record Shown(String id) {}

  public abstract static class Builder<M extends Builder<M>> {
    public M self;
  }

  public static class Fluent<T extends Comparable<T>> {
    public T value;
    public List<? extends T> values;
  }

  public enum Kind {
    A
  }

  public static class Page {
    public Builder<?> builder;
    public Fluent<String> fluent;
    public Kind kind;
    public Shown shown;
  }

  @Retention(RetentionPolicy.RUNTIME)
  @interface Service {}

  public record Hidden(String secret) {}

  /** A collaborator: what the page calls, never what it shows. */
  @Service
  public static class TariffService {
    public Builder<?> mapper;
    public Hidden hidden;
  }

  @Title("Contract")
  public static class ServicePage {
    final TariffService service = new TariffService();
    public Shown shown;
  }

  @Test
  void aSelfReferencingTypeVariableEndsTheWalk() {
    var closure = WireTypes.closure(List.of(Page.class));

    assertThat(closure).contains(Page.class.getName(), Shown.class.getName());
  }

  @Test
  void aPagesServiceIsNotWalkedInto() {
    var closure = WireTypes.closure(List.of(ServicePage.class));

    assertThat(closure).contains(ServicePage.class.getName(), Shown.class.getName());
    assertThat(closure).doesNotContain(TariffService.class.getName(), Hidden.class.getName());
  }
}
