package io.mateu.core.domain.out.fragmentmapper.mappers;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.mateu.dtos.ComparisonCardDto;
import io.mateu.uidl.data.ComparisonCard;
import org.junit.jupiter.api.Test;

/** A comparison that is good when it falls says so on the wire (3.5), and only then. */
class ComparisonCardMapperTest {

  private static final ObjectMapper JSON = new ObjectMapper();

  @Test
  void lowerIsBetterTravelsOnlyWhenSet() throws Exception {
    var cost =
        ComparisonCard.builder()
            .title("Cost")
            .leftValue("€12k")
            .rightValue("€10k")
            .delta("-17%")
            .trend("down")
            .lowerIsBetter(true)
            .build();
    var dto = (ComparisonCardDto) ComparisonCardMapper.mapComparisonCardToDto(cost).metadata();
    assertThat(dto.lowerIsBetter()).isTrue();
    assertThat(JSON.writeValueAsString(dto)).contains("\"lowerIsBetter\":true");

    var revenue =
        new ComparisonCard(null, "Revenue", null, "€38k", null, "€48k", "+26%", "up", null, null);
    assertThat(revenue.lowerIsBetter()).isFalse();
    assertThat(
            JSON.writeValueAsString(
                ComparisonCardMapper.mapComparisonCardToDto(revenue).metadata()))
        .doesNotContain("lowerIsBetter");
  }
}
