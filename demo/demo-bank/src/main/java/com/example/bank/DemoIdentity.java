package com.example.bank;

import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.security.CallerIdentity;
import io.mateu.uidl.security.PrincipalResolver;
import java.util.List;
import java.util.Optional;
import org.springframework.stereotype.Component;

/**
 * A DEMO DEVICE — never do this in a real app: every visitor is the customer "ana".
 *
 * <p>Mateu does not authenticate: in a real app the caller comes from what your framework
 * authenticated (Spring Security, an OIDC login…). Step-up needs a signed-in caller — it confirms
 * that the person at the keyboard is still that caller — so the demo pretends one.
 */
@Component
public class DemoIdentity implements PrincipalResolver {

  @Override
  public Optional<CallerIdentity> resolve(HttpRequest httpRequest) {
    return Optional.of(CallerIdentity.withRoles("ana", List.of("customer")));
  }
}
