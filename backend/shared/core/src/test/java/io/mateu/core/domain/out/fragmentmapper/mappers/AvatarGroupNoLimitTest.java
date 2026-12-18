package io.mateu.core.domain.out.fragmentmapper.mappers;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.mateu.uidl.data.Avatar;
import io.mateu.uidl.data.AvatarGroup;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * An AvatarGroup with no limit went out as {@code maxItemsVisible: 0}, which a renderer read as a
 * limit (1 avatar + "+2"). Omitted must mean "no limit": the member is absent from the wire.
 */
class AvatarGroupNoLimitTest {

  private static final ObjectMapper MAPPER = new ObjectMapper();

  private static List<Avatar> three() {
    return List.of(
        Avatar.builder().name("Ada").build(),
        Avatar.builder().name("Alan").build(),
        Avatar.builder().name("Grace").build());
  }

  @Test
  void noLimitIsAbsentFromTheWire() {
    var metadata =
        MAPPER.valueToTree(
            AvatarGroupMapper.mapAvatarGroupToDto(new AvatarGroup(three(), 0)).metadata());

    assertThat(metadata.has("maxItemsVisible")).isFalse();
    assertThat(metadata.get("avatars")).hasSize(3);
  }

  @Test
  void aLimitTravels() {
    var metadata =
        MAPPER.valueToTree(
            AvatarGroupMapper.mapAvatarGroupToDto(new AvatarGroup(three(), 2)).metadata());

    assertThat(metadata.get("maxItemsVisible").asInt()).isEqualTo(2);
  }
}
