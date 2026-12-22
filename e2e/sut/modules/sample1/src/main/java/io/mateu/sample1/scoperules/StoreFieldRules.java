package io.mateu.sample1.scoperules;

import io.mateu.core.infra.fieldrules.InMemoryFieldOverrideStore;
import io.mateu.uidl.data.FieldOverride;
import io.mateu.uidl.interfaces.FieldOverrideStore;
import io.mateu.uidl.interfaces.FieldRuleScopes;
import io.mateu.uidl.interfaces.HttpRequest;
import jakarta.inject.Named;
import java.util.List;

/**
 * The per-site field rules of {@link StoreCustomer}, kept in memory: what an admin screen would
 * write to a table. The scope chain is {@code global → site:<picked store> → user:<name>}.
 */
@Named
public class StoreFieldRules implements FieldOverrideStore, FieldRuleScopes {

  static final InMemoryFieldOverrideStore RULES =
      new InMemoryFieldOverrideStore()
          .readOnly(GLOBAL, "StoreCustomer", "discount", true)
          .readOnly("site:Madrid", "StoreCustomer", "discount", false)
          .required("site:Barcelona", "StoreCustomer", "taxId", true)
          .visible("site:Lisbon", "StoreCustomer", "loyaltyNumber", false)
          .required("site:Lisbon", "StoreCustomer", "email", false);

  @Override
  public List<FieldOverride> overrides(String viewId, List<String> scopeChain) {
    return RULES.overrides(viewId, scopeChain);
  }

  @Override
  public List<String> scopeChain(HttpRequest httpRequest) {
    return FieldRuleScopes.fromAppContext(httpRequest, "site");
  }
}
