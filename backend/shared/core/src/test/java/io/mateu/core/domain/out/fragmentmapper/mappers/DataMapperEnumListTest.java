package io.mateu.core.domain.out.fragmentmapper.mappers;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/**
 * A row with a {@code List<SomeEnum>} field (an API key's scopes) is sent as the constants' names.
 * It used to be mapped as a pojo, reflecting into java.lang.Enum, which the module system refuses
 * (InaccessibleObjectException: the whole listing failed with «Something went wrong»).
 */
class DataMapperEnumListTest {

  enum Scope {
    read,
    write
  }

  record Key(String name, List<Scope> scopes) {}

  @Test
  void aListOfEnumConstantsIsSentAsTheirNames() {
    var row =
        (Map<?, ?>)
            DataMapper.mapItem(new Key("Deploy", List.of(Scope.read, Scope.write)), 0, null);

    assertThat(row.get("scopes")).isEqualTo(List.of("read", "write"));
    assertThat(row.get("name")).isEqualTo("Deploy");
  }

  @Test
  void anEnumConstantOnItsOwnIsItsName() {
    assertThat(DataMapper.mapItem(Scope.write, 0, null)).isEqualTo("write");
  }
}
