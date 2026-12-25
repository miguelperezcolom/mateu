package io.mateu.core.infra.offline;

/** Forgets the offline datasets of the test before, for the tests of other packages. */
public final class FreshOffline {

  private FreshOffline() {}

  public static void forget() {
    OfflineManifests.reset();
  }
}
