package io.mateu.apptemplates.common;

import io.mateu.apptemplates.common.contract.AppTemplateContract;
import java.time.Clock;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * What every template shares: its contract, read from the classpath ({@code
 * contract/app-template.yaml}, copied there by the template's build), and a clock.
 */
@Configuration
public class CommonConfiguration {

  @Bean
  @ConditionalOnMissingBean
  public Clock clock() {
    return Clock.systemDefaultZone();
  }

  @Bean
  @ConditionalOnMissingBean
  public AppTemplateContract appTemplateContract(
      @Value("${app.template.contract:contract/app-template.yaml}") String location) {
    return AppTemplateContract.fromClasspath(location);
  }
}
