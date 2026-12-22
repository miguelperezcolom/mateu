package io.mateu.core.infra.security.stepup;

import io.mateu.uidl.di.MateuBeanProvider;
import io.mateu.uidl.security.StepUpDirectory;
import io.mateu.uidl.security.StepUpPins;
import io.mateu.uidl.security.StepUpProvider;
import io.mateu.uidl.security.StepUpSecretRepository;
import io.mateu.uidl.security.TotpSecrets;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Supplier;

/**
 * The step-up verifiers of the app: its own {@link StepUpProvider} beans first, then Mateu's, each
 * active once the app supplies what it needs and has no provider of its own with that method:
 *
 * <ul>
 *   <li>{@code totp}: a {@link StepUpSecretRepository} (enrolment on first use) or a {@link
 *       TotpSecrets} bean;
 *   <li>{@code supervisor-totp}: a {@link StepUpSecretRepository} and a {@link StepUpDirectory};
 *   <li>{@code pin}: a {@link StepUpPins}; {@code supervisor-pin}: with a {@link StepUpDirectory};
 *   <li>{@code oidc}: the {@code mateu.step-up.oidc.*} settings.
 * </ul>
 *
 * Looked up only when a {@code @StepUp} action is reached.
 */
public final class StepUpProviders {

  private static volatile OidcStepUpProvider oidc;

  private StepUpProviders() {}

  public static List<StepUpProvider> all() {
    var providers = new ArrayList<StepUpProvider>();
    try {
      providers.addAll(MateuBeanProvider.getBeans(StepUpProvider.class));
    } catch (RuntimeException e) {
      // no container (tests without one): none
    }
    var repository = first(StepUpSecretRepository.class);
    var directory = first(StepUpDirectory.class);
    var pins = first(StepUpPins.class);
    if (repository != null) {
      add(providers, TotpStepUpProvider.METHOD, () -> new TotpStepUpProvider(repository));
      if (directory != null) {
        add(
            providers,
            TotpOverrideStepUpProvider.METHOD,
            () -> new TotpOverrideStepUpProvider(repository, directory));
      }
    } else {
      var secrets = first(TotpSecrets.class);
      if (secrets != null) {
        add(providers, TotpStepUpProvider.METHOD, () -> new TotpStepUpProvider(secrets));
      }
    }
    if (pins != null) {
      add(providers, PinStepUpProvider.METHOD, () -> new PinStepUpProvider(pins));
      if (directory != null) {
        add(
            providers,
            PinStepUpProvider.OVERRIDE_METHOD,
            () -> new PinStepUpProvider(pins, directory));
      }
    }
    if (OidcStepUpProvider.configured()) {
      add(providers, OidcStepUpProvider.METHOD, StepUpProviders::oidc);
    }
    return providers;
  }

  /**
   * The provider for {@code method}; a blank method is {@value StepUpSettings#DEFAULT_METHOD}'s,
   * else the first one. Null when none.
   */
  public static StepUpProvider find(String method) {
    var providers = all();
    var wanted = method == null || method.isBlank() ? StepUpSettings.defaultMethod() : method;
    if (wanted == null || wanted.isBlank()) {
      return providers.isEmpty() ? null : providers.get(0);
    }
    return providers.stream().filter(p -> wanted.equals(p.method())).findFirst().orElse(null);
  }

  private static void add(
      List<StepUpProvider> providers, String method, Supplier<StepUpProvider> provider) {
    if (providers.stream().noneMatch(p -> method.equals(p.method()))) {
      providers.add(provider.get());
    }
  }

  private static OidcStepUpProvider oidc() {
    // one instance: it caches the IdP's discovery document
    var known = oidc;
    if (known == null) {
      synchronized (StepUpProviders.class) {
        if (oidc == null) {
          oidc = new OidcStepUpProvider();
        }
        known = oidc;
      }
    }
    return known;
  }

  private static <T> T first(Class<T> type) {
    try {
      return MateuBeanProvider.getBeans(type).stream().findFirst().orElse(null);
    } catch (RuntimeException e) {
      return null;
    }
  }
}
