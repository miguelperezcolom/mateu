package io.mateu.apptemplates.common.security;

import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.security.CallerIdentity;
import io.mateu.uidl.security.PrincipalResolver;
import io.mateu.uidl.security.UserProfile;
import io.mateu.uidl.security.UserProfileSupplier;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/**
 * The made-up user a template runs as on sample data, so the user menu, the role checks and the
 * audit log have someone to show. ON by default in the templates' {@code application.properties}
 * ({@code app.demo-user.enabled=true}); turn it off as soon as your framework authenticates users
 * (Spring Security, an OIDC resource server…) — Mateu then reads THAT identity.
 */
@Component
@ConditionalOnProperty(name = "app.demo-user.enabled", havingValue = "true")
public class DemoIdentity implements PrincipalResolver, UserProfileSupplier {

  private final Caller caller;
  private final String email;

  public DemoIdentity(
      @Value("${app.demo-user.name:Alex Morgan}") String name,
      @Value("${app.demo-user.email:alex.morgan@example.com}") String email,
      @Value("${app.demo-user.roles:admin}") String roles) {
    this.caller =
        new Caller(
            name, Arrays.stream(roles.split(",")).map(String::trim).filter(r -> !r.isBlank()).toList());
    this.email = email;
    Callers.demo(caller);
  }

  @Override
  public Optional<CallerIdentity> resolve(HttpRequest httpRequest) {
    return Optional.of(CallerIdentity.withRoles(caller.name(), caller.roles()));
  }

  @Override
  public Optional<UserProfile> profile(HttpRequest httpRequest) {
    return Optional.of(new UserProfile(caller.name(), email, null));
  }

  public List<String> roles() {
    return caller.roles();
  }
}
