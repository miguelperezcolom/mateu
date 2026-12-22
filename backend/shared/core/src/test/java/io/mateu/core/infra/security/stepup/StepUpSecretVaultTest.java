package io.mateu.core.infra.security.stepup;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import io.mateu.uidl.security.InMemoryStepUpSecretRepository;
import io.mateu.uidl.security.StepUpSecretRepository;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

/** TOTP secrets are encrypted at rest, bound to their user, and need a key outside demos. */
class StepUpSecretVaultTest {

  /** A repository of the app's own (not the demo one). */
  static class MapRepository implements StepUpSecretRepository {
    final Map<String, String> values = new HashMap<>();

    @Override
    public String load(String key) {
      return values.get(key);
    }

    @Override
    public void save(String key, String value) {
      values.put(key, value);
    }

    @Override
    public void delete(String key) {
      values.remove(key);
    }
  }

  @AfterEach
  void clearKey() {
    System.clearProperty(StepUpSettings.SECRET_STORE_KEY);
  }

  @Test
  void theRepositoryNeverSeesTheSecret() {
    System.setProperty(
        StepUpSettings.SECRET_STORE_KEY, "a long random key for the tests 0123456789");
    var repository = new MapRepository();
    var vault = new StepUpSecretVault(repository);
    var secret = vault.startEnrolment("Ana");
    assertThat(vault.pending("ana")).isEqualTo(secret);
    vault.confirm("ana", secret);
    assertThat(vault.confirmed(" ANA ")).isEqualTo(secret);
    assertThat(vault.pending("ana")).isNull();
    assertThat(repository.values).containsOnlyKeys("totp:ana");
    assertThat(repository.values.get("totp:ana")).doesNotContain(secret);
  }

  @Test
  void aValueCopiedUnderAnotherUserDoesNotDecrypt() {
    System.setProperty(
        StepUpSettings.SECRET_STORE_KEY, "a long random key for the tests 0123456789");
    var repository = new MapRepository();
    var vault = new StepUpSecretVault(repository);
    vault.confirm("ana", Totp.newSecret());
    repository.values.put("totp:mallory", repository.values.get("totp:ana"));
    assertThat(vault.confirmed("mallory")).isNull();
  }

  @Test
  void anotherKeyDecryptsNothing() {
    System.setProperty(StepUpSettings.SECRET_STORE_KEY, "first key 0123456789 0123456789 012345");
    var repository = new MapRepository();
    new StepUpSecretVault(repository).confirm("ana", Totp.newSecret());
    System.setProperty(StepUpSettings.SECRET_STORE_KEY, "second key 0123456789 0123456789 01234");
    assertThat(new StepUpSecretVault(repository).confirmed("ana")).isNull();
  }

  @Test
  void anAppRepositoryNeedsAKey() {
    var vault = new StepUpSecretVault(new MapRepository());
    assertThat(vault.usable()).isFalse();
    assertThatThrownBy(() -> vault.startEnrolment("ana")).isInstanceOf(IllegalStateException.class);
    // the demo repository works without one (a random key of the process)
    var demo = new StepUpSecretVault(new InMemoryStepUpSecretRepository());
    assertThat(demo.usable()).isTrue();
    demo.confirm("ana", "JBSWY3DPEHPK3PXP");
    assertThat(demo.confirmed("ana")).isEqualTo("JBSWY3DPEHPK3PXP");
  }
}
