package io.mateu.core.application;

import io.mateu.core.testutil.TestMateu;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;

/** {@link PartsOfAListSyncTest} with the classes registered as WebFlux, Quarkus and Helidon do. */
class PartsOfAListCompiledRoutesSyncTest extends PartsOfAListSyncTest {

  @BeforeAll
  static void asTheyDo() {
    TestMateu.compiledRoutes(true);
  }

  @AfterAll
  static void asBefore() {
    TestMateu.compiledRoutes(false);
  }
}
