package io.mateu.explorer;

import org.springframework.context.annotation.Configuration;
import org.springframework.http.CacheControl;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * The Explorer's own files, renderers included, are asked for again on every visit (304 when they
 * have not changed), like Mateu's /assets. A renderer's entry file keeps its name from one build to
 * the next while the parts it loads do not: without this header a browser could keep the old entry
 * and ask for parts that are gone.
 */
@Configuration
public class ExplorerFiles implements WebMvcConfigurer {

  @Override
  public void addResourceHandlers(ResourceHandlerRegistry registry) {
    registry
        .addResourceHandler("/explorer/**")
        .addResourceLocations("classpath:/static/explorer/")
        .setCacheControl(CacheControl.noCache());
  }
}
