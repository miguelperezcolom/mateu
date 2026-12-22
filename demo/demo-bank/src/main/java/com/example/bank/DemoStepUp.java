package com.example.bank;

import io.mateu.uidl.security.CallerIdentity;
import io.mateu.uidl.security.InMemoryStepUpSecretRepository;
import io.mateu.uidl.security.StepUpDirectory;
import io.mateu.uidl.security.StepUpPins;
import io.mateu.uidl.security.StepUpSecretRepository;
import java.util.List;
import java.util.Map;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * The demo's step-up verifiers — Mateu's built-in ones, switched on by three beans:
 *
 * <ul>
 *   <li>a {@link StepUpSecretRepository} → {@code totp} with ENROLMENT: the first time the user is
 *       asked, the dialog shows a QR code for their authenticator app and the first code confirms
 *       it. DEMO ONLY: the in-memory repository forgets every enrolment on restart; a real app
 *       stores the (already encrypted) values in a table and sets {@code
 *       mateu.step-up.secret-store-key};
 *   <li>a {@link StepUpPins} + a {@link StepUpDirectory} → {@code supervisor-pin}: another user's
 *       id + PIN (the fee waiver). The PINs are hashed (PBKDF2) — still, two hard-coded users are
 *       a demo, never a pattern.
 * </ul>
 */
@Configuration
public class DemoStepUp {

  /** The demo supervisor (the Fee waiver page says so). */
  public static final String SUPERVISOR = "lucia";

  public static final String SUPERVISOR_PIN = "2468";

  private static final Map<String, String> PIN_HASHES =
      Map.of(SUPERVISOR, StepUpPins.hash(SUPERVISOR_PIN), "marc", StepUpPins.hash("1357"));

  private static final Map<String, CallerIdentity> USERS =
      Map.of(
          SUPERVISOR, CallerIdentity.withRoles(SUPERVISOR, List.of("supervisor")),
          "marc", CallerIdentity.withRoles("marc", List.of("customer")));

  @Bean
  StepUpSecretRepository stepUpSecrets() {
    return new InMemoryStepUpSecretRepository();
  }

  @Bean
  StepUpPins stepUpPins() {
    return PIN_HASHES::get;
  }

  @Bean
  StepUpDirectory stepUpDirectory() {
    return USERS::get;
  }
}
