package io.mateu.core.domain.out.fragmentmapper.mappers;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.dtos.MasterDetailLayoutDto;
import io.mateu.dtos.OrientationDto;
import io.mateu.dtos.SplitLayoutVariantDto;
import io.mateu.uidl.data.MasterDetailLayout;
import io.mateu.uidl.data.Orientation;
import io.mateu.uidl.data.SplitLayoutVariant;
import io.mateu.uidl.data.Text;
import org.junit.jupiter.api.Test;

/**
 * {@code MasterDetailLayout.variant} (documented, in the specs schema) was dropped: the mapper only
 * carried {@code orientation}. It travels like a {@code SplitLayout}'s variant.
 */
class MasterDetailLayoutVariantTest {

  private static MasterDetailLayoutDto metadataOf(MasterDetailLayout layout) {
    return (MasterDetailLayoutDto)
        MasterDetailLayoutMapper.mapMasterDetailLayoutToDto(layout, null, null, null, null, null)
            .metadata();
  }

  @Test
  void theVariantTravelsWithTheOrientation() {
    var layout =
        MasterDetailLayout.builder()
            .master(new Text("Master"))
            .detail(new Text("Detail"))
            .orientation(Orientation.vertical)
            .variant(SplitLayoutVariant.small)
            .build();

    var metadata = metadataOf(layout);

    assertThat(metadata.orientation()).isEqualTo(OrientationDto.vertical);
    assertThat(metadata.variant()).isEqualTo(SplitLayoutVariantDto.small);
  }

  @Test
  void noVariantIsSentAsAbsent() {
    var layout = MasterDetailLayout.builder().master(new Text("Master")).build();

    assertThat(metadataOf(layout).variant()).isNull();
  }
}
