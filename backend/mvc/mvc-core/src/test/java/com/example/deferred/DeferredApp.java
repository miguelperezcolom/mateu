package com.example.deferred;

import com.example.parity.ParityApp;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** Pages whose parts load after them, and the service that answers what they ask for. */
@SpringBootApplication
@Import(DeferredApp.Service.class)
public class DeferredApp {

  static final List<String> SAVED = new CopyOnWriteArrayList<>();

  @Bean
  SecurityFilterChain permitAll(HttpSecurity http) throws Exception {
    return new ParityApp().permitAll(http);
  }

  @RestController
  static class Service {
    @GetMapping("/service/guest")
    Map<String, Object> guest() {
      return Map.of("name", "Ann", "notes", "allergic to nuts", "card", "4111");
    }
  }
}
