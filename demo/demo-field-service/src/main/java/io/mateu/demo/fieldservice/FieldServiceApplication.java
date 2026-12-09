package io.mateu.demo.fieldservice;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/** A field technician's app that keeps working without connection (offline sync, experimental). */
@SpringBootApplication
public class FieldServiceApplication {

  public static void main(String[] args) {
    SpringApplication.run(FieldServiceApplication.class, args);
  }
}
