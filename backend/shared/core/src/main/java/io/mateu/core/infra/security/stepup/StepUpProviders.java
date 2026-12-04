package io.mateu.core.infra.security.stepup;

import io.mateu.uidl.di.MateuBeanProvider;
import io.mateu.uidl.security.StepUpProvider;
import io.mateu.uidl.security.TotpSecrets;
import java.util.ArrayList;
import java.util.List;

/**
 * The step-up providers of the app: its {@link StepUpProvider} beans, then — when it supplies a
 * {@link TotpSecrets} bean and has no {@code totp} provider of its own — Mateu's {@link
 * TotpStepUpProvider}. Looked up only when a {@code @StepUp} action is reached.
 */
public final class StepUpProviders {

  private StepUpProviders() {}

  public static List<StepUpProvider> all() {
    var providers = new ArrayList<StepUpProvider>();
    try {
      providers.addAll(MateuBeanProvider.getBeans(StepUpProvider.class));
    } catch (RuntimeException e) {
      // no container (tests without one): none
    }
    if (providers.stream().noneMatch(p -> TotpStepUpProvider.METHOD.equals(p.method()))) {
      try {
        MateuBeanProvider.getBeans(TotpSecrets.class).stream()
            .findFirst()
            .ifPresent(secrets -> providers.add(new TotpStepUpProvider(secrets)));
      } catch (RuntimeException e) {
        // none
      }
    }
    return providers;
  }

  /** The provider for {@code method}; a blank method is the first one. Null when none. */
  public static StepUpProvider find(String method) {
    var providers = all();
    if (method == null || method.isBlank()) {
      return providers.isEmpty() ? null : providers.get(0);
    }
    return providers.stream().filter(p -> method.equals(p.method())).findFirst().orElse(null);
  }
}
