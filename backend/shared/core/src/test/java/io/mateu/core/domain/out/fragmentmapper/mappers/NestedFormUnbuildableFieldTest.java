package io.mateu.core.domain.out.fragmentmapper.mappers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;

import io.mateu.core.infra.reflection.ReflectionInstanceFactory;
import io.mateu.core.testutil.FakeHttpRequest;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.MateuInstanceFactory;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Looking for a nested form's actions walks the view's fields and their fields. A collaborator the
 * view holds (a validator built in its constructor) may hold a library object whose own fields are
 * null and cannot be built (a constructor that refuses its defaults): that is not a nested form,
 * and the view must still render. Seen with EventConductor's forms console on 3.0.25: a JSON-schema
 * validator's {@code SchemaContext} ("Dialect must not be null") broke the whole home page.
 */
class NestedFormUnbuildableFieldTest {

  /** Stands in for a library type: its only constructor refuses to build with no arguments. */
  public static class Context {
    public Context() {
      throw new IllegalArgumentException("Dialect must not be null");
    }
  }

  /** Stands in for a library registry: holds a context it builds lazily, so the field is null. */
  public static class Registry {
    Context context;
  }

  /** The app's collaborator, built by the view itself (no injection annotation). */
  public static class Validator {
    final Registry registry = new Registry();
  }

  public static class View {
    final Validator validator = new Validator();
    String name = "x";
  }

  @BeforeEach
  void setUp() {
    // the real factory, as in an app: it calls the type's constructor
    var reflection =
        new ReflectionInstanceFactory(
            new io.mateu.core.domain.ports.BeanProvider() {
              @Override
              public <T> T getBean(Class<T> clazz) {
                return null;
              }

              @Override
              public <T> java.util.Collection<T> getBeans(Class<T> clazz) {
                return java.util.List.of();
              }
            });
    MateuInstanceFactory.setInstanceFactory(
        new io.mateu.uidl.interfaces.InstanceFactory() {
          @Override
          public <T> T newInstance(Class<T> type, HttpRequest httpRequest) {
            return reflection.newInstance(type, Map.of(), httpRequest);
          }

          @Override
          public <T> T newInstance(
              Class<T> type, Map<String, Object> data, HttpRequest httpRequest) {
            return reflection.newInstance(type, data, httpRequest);
          }
        });
  }

  @AfterEach
  void tearDown() {
    MateuInstanceFactory.setInstanceFactory(null);
  }

  @Test
  void anUnbuildableFieldBelowTheViewIsNotANestedFormAndTheViewStillMaps() {
    var request = new FakeHttpRequest(RunActionRqDto.builder().route("/v").build());
    assertThatCode(() -> ActionMapper.createActions(new View(), request))
        .doesNotThrowAnyException();
    assertThat(ActionMapper.createActions(new View(), request)).isNotNull();
  }
}
