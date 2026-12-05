package io.mateu.demo.openapi;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/**
 * A UI generated from an OpenAPI document. Everything the user sees is the YAML under {@code
 * specs/ui}, written by {@code mateu-bundle:ui-from-openapi} from the Star Wars API's OpenAPI.
 */
@SpringBootApplication
public class OpenApiDemoApplication {

  public static void main(String[] args) {
    SpringApplication.run(OpenApiDemoApplication.class, args);
  }
}
