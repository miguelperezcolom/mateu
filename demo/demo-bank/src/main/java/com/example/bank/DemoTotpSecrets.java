package com.example.bank;

import io.mateu.uidl.security.CallerIdentity;
import io.mateu.uidl.security.TotpSecrets;
import org.springframework.stereotype.Component;

/**
 * Where each user's authenticator secret lives. With this bean Mateu's built-in {@code totp}
 * provider is active. A real app reads the secret the user enrolled (and keeps it encrypted); the
 * demo has one, shown on the "Authenticator" page so you can add it to your phone.
 */
@Component
public class DemoTotpSecrets implements TotpSecrets {

  public static final String SECRET = "JBSWY3DPEHPK3PXP";

  @Override
  public String secretFor(CallerIdentity caller) {
    return SECRET;
  }
}
