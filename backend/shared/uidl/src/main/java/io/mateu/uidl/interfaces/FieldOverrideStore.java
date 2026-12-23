package io.mateu.uidl.interfaces;

import io.mateu.uidl.annotations.Experimental;
import io.mateu.uidl.data.FieldOverride;
import java.util.List;

/**
 * Where an app keeps its per-scope field rules: "in site BCN the {@code taxId} of a {@code
 * Customer} is required", "for user ann {@code discount} is read-only". Register one as a bean;
 * with none, nothing is overridden.
 *
 * <p>Mateu asks once per view per request, with the request's scope chain ({@link FieldRuleScopes},
 * most general first), and merges the answer: per field and per attribute, the entry whose scope
 * comes LATEST in the chain wins; entries of scopes outside the chain are ignored. An override
 * beats the declaration both ways ({@code @NotEmpty}, {@code @Hidden}, {@code ReadOnly}, the
 * per-view suppliers) but never lifts an access rule ({@code @EyesOnly}, {@code ReadOnlyUnless},
 * {@code @DisabledUnless}) or a technical lock (a generated value, the id, the version, a read-only
 * view). It is applied on render, in the client validations and rules, in the server's own check
 * before a validating action, and to what the client may write.
 *
 * <p>The answer is read on every request (cached for that request only): cache in the store when it
 * is slow — the call carries the whole chain, so {@code (viewId, scopeChain)} is a good key.
 */
@Experimental("field rules by scope (since 3.4)")
public interface FieldOverrideStore {

  /**
   * Every override the scopes of {@code scopeChain} hold for the view {@code viewId} — the simple
   * name of the form's class ({@code Customer}). Never null.
   */
  List<FieldOverride> overrides(String viewId, List<String> scopeChain);

  /** The store that overrides nothing (what an app without a store gets). */
  static FieldOverrideStore none() {
    return (viewId, scopeChain) -> List.of();
  }
}
