package com.example.bank;

import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.security.CallerIdentity;
import io.mateu.uidl.security.StepUpInput;
import io.mateu.uidl.security.StepUpProvider;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Component;

/**
 * DEMO ONLY — never do this in a real app: two users and their PINs, in memory, in clear text.
 *
 * <p>The {@code supervisor} step-up provider: a supervisor override. The prompt asks for ANOTHER
 * user's id and PIN; this answers who that user is (their roles), and Mateu checks the rest — that
 * they hold the role the action names and that they are not the caller. A real provider looks the
 * user up in the app's directory, compares a HASHED PIN in constant time, and answers null for an
 * unknown user and a wrong PIN alike.
 */
@Component
public class DemoSupervisors implements StepUpProvider {

  /** The demo supervisor (the Fee waiver page says so). */
  public static final String SUPERVISOR = "lucia";

  public static final String SUPERVISOR_PIN = "2468";

  private record DemoUser(String pin, CallerIdentity identity) {}

  private static final Map<String, DemoUser> USERS =
      Map.of(
          SUPERVISOR,
          new DemoUser(SUPERVISOR_PIN, CallerIdentity.withRoles(SUPERVISOR, List.of("supervisor"))),
          "marc",
          new DemoUser("1357", CallerIdentity.withRoles("marc", List.of("customer"))));

  @Override
  public String method() {
    return "supervisor";
  }

  @Override
  public StepUpInput input() {
    return StepUpInput.credentials;
  }

  @Override
  public CallerIdentity approve(
      String userId, String secret, CallerIdentity caller, HttpRequest httpRequest) {
    var user = USERS.get(userId);
    if (user == null
        || !MessageDigest.isEqual(
            user.pin().getBytes(StandardCharsets.UTF_8), secret.getBytes(StandardCharsets.UTF_8))) {
      return null;
    }
    return user.identity();
  }
}
