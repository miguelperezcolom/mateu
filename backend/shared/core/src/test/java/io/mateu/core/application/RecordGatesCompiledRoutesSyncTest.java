package io.mateu.core.application;

import io.mateu.core.testutil.TestMateu;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;

/** {@link RecordGatesSyncTest} with the classes registered as WebFlux, Quarkus and Helidon do. */
class RecordGatesCompiledRoutesSyncTest extends RecordGatesSyncTest {

  @BeforeAll
  static void asTheyDo() {
    TestMateu.compiledRoutes(true);
  }

  @AfterAll
  static void asBefore() {
    TestMateu.compiledRoutes(false);
  }
}
