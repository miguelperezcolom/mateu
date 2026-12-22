package io.mateu.uidl.security;

import io.mateu.uidl.annotations.Experimental;
import java.util.concurrent.ConcurrentHashMap;

/**
 * A {@link StepUpSecretRepository} in memory — FOR DEMOS AND TESTS: everything enrolled is
 * forgotten when the process stops, and each instance of the app has its own. With this one (and
 * only this one) Mateu may encrypt with a random key of the process when {@code
 * mateu.step-up.secret-store-key} is not set.
 */
@Experimental("Step-up verifiers (3.4)")
public final class InMemoryStepUpSecretRepository implements StepUpSecretRepository {

  private final ConcurrentHashMap<String, String> values = new ConcurrentHashMap<>();

  @Override
  public String load(String key) {
    return key == null ? null : values.get(key);
  }

  @Override
  public void save(String key, String value) {
    values.put(key, value);
  }

  @Override
  public void delete(String key) {
    if (key != null) {
      values.remove(key);
    }
  }
}
