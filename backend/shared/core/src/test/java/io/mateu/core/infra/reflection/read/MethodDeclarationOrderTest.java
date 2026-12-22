package io.mateu.core.infra.reflection.read;

import static org.assertj.core.api.Assertions.assertThat;

import java.lang.reflect.Method;
import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.Test;

class MethodDeclarationOrderTest {

  @SuppressWarnings("unused")
  static class Toolbarish {
    public void zebra() {}

    public void apple(String s, int n) {}

    public long[] mango(List<String> l) {
      return null;
    }

    public void apple() {}

    public void banana() {}
  }

  @SuppressWarnings("unused")
  static class Child extends Toolbarish {
    public void cherry() {}

    public void mango() {}

    @Override
    public void apple() {}
  }

  @Test
  void theMethodsComeInTheOrderTheSourceDeclaresThem() {
    assertThat(
            // a coverage agent adds synthetic methods of its own: not the source's
            Arrays.stream(MethodDeclarationOrder.declaredMethods(Toolbarish.class))
                .filter(m -> !m.isSynthetic())
                .map(this::id))
        .containsExactly("zebra()", "apple(2)", "mango(1)", "apple()", "banana()");
  }

  @Test
  void allMethodsKeepTheParentsOrderAndAnOverrideTakesItsPlace() {
    var methods =
        AllMethodsProvider.getAllMethods(Child.class).stream()
            .filter(m -> m.getDeclaringClass() != Object.class && !m.isSynthetic())
            .toList();
    var names = methods.stream().map(this::id).toList();
    assertThat(names)
        .containsExactly(
            "zebra()", "apple(2)", "mango(1)", "apple()", "banana()", "cherry()", "mango()");
    assertThat(methods.get(3).getDeclaringClass()).isEqualTo(Child.class);
  }

  @Test
  void theDescriptorIsTheJvmOne() throws Exception {
    assertThat(MethodDeclarationOrder.descriptorOf(Toolbarish.class.getMethod("mango", List.class)))
        .isEqualTo("(Ljava/util/List;)[J");
  }

  private String id(Method m) {
    return m.getName() + "(" + (m.getParameterCount() == 0 ? "" : m.getParameterCount()) + ")";
  }
}
