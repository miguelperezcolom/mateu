package io.mateu.core.domain.out.fragmentmapper.mappers;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.mateu.uidl.data.Chart;
import io.mateu.uidl.data.ChartAxisScale;
import io.mateu.uidl.data.ChartOptions;
import io.mateu.uidl.data.ChartScales;
import io.mateu.uidl.data.ChartType;
import org.junit.jupiter.api.Test;

/**
 * A chart with only a {@code y} scale went out as {@code "scales":{"y":{…},"z":null}}; Chart.js
 * treats every key of {@code options.scales} as a scale and logged "Invalid scale configuration for
 * scale: z". Absent scales are left out of the wire.
 */
class ChartScalesWireTest {

  private static final ObjectMapper MAPPER = new ObjectMapper();

  private static String chartOptionsJson(ChartOptions options) throws Exception {
    var chart = new Chart(ChartType.bar, null, options, null, null);
    var metadata = MAPPER.valueToTree(ChartMapper.mapChartToDto(chart).metadata());
    return metadata.get("chartOptions").toString();
  }

  @Test
  void anAbsentScaleIsNotSentAsNull() throws Exception {
    var json =
        chartOptionsJson(new ChartOptions(false, new ChartScales(new ChartAxisScale(true), null)));

    assertThat(json).contains("\"y\":{\"beginAtZero\":true}").doesNotContain("\"z\"");
  }

  @Test
  void noScalesAtAllIsNotSentAsNull() throws Exception {
    assertThat(chartOptionsJson(new ChartOptions(true, null))).doesNotContain("scales");
  }
}
