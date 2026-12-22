package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.infra.fieldrules.InMemoryFieldOverrideStore;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.FormFieldDto;
import io.mateu.dtos.MessageDto;
import io.mateu.dtos.RuleDto;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.ServerSideComponentDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.dtos.ValidationDto;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.Rule;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.FieldOverride;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.RuleAction;
import io.mateu.uidl.data.RuleFieldAttribute;
import io.mateu.uidl.interfaces.FieldOverrideStore;
import io.mateu.uidl.interfaces.FieldRuleScopes;
import jakarta.validation.constraints.NotEmpty;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * Field rules by scope: a {@link FieldOverrideStore} holds required / visible / read-only overrides
 * per scope, the app's {@link FieldRuleScopes} says the request's chain (here from the {@code
 * region} and {@code site} app contexts), and the most specific scope wins — on render, in the
 * client validations and rules, in the server's own check and in what the client may write.
 */
class FieldRulesByScopeSyncTest {

  @UI("/scoped-customer")
  public static class ScopedCustomer {
    public String name;

    public String taxId;

    @NotEmpty public String email;

    public String loyaltyNumber;

    @ReadOnly public String code = "C-1";

    public String discount = "0";

    @Hidden public String internalNote;

    @Button
    Message save() {
      return new Message("saved " + discount + "/" + loyaltyNumber);
    }
  }

  /** A view whose own client rule drives taxId's requiredness: the override must win. */
  @UI("/scoped-ruled")
  @Rule(
      filter = "true",
      action = RuleAction.SetDataValue,
      fieldName = "taxId",
      fieldAttribute = RuleFieldAttribute.required,
      expression = "state.company === true",
      result = io.mateu.uidl.data.RuleResult.Continue,
      value = "",
      actionId = "")
  public static class ScopedRuled {
    public boolean company;
    public String taxId;
  }

  static final InMemoryFieldOverrideStore STORE =
      new InMemoryFieldOverrideStore()
          .readOnly(FieldRuleScopes.GLOBAL, "ScopedCustomer", "discount", true)
          .visible("region:NORTH", "ScopedCustomer", "loyaltyNumber", false)
          .required("region:NORTH", "ScopedCustomer", "email", false)
          .required("site:BCN", "ScopedCustomer", "taxId", true)
          .visible("site:BCN", "ScopedCustomer", "loyaltyNumber", true)
          .readOnly("site:BCN", "ScopedCustomer", "code", false)
          .visible("site:BCN", "ScopedCustomer", "internalNote", true)
          .required("site:BCN", "ScopedRuled", "taxId", true);

  static final FieldRuleScopes SCOPES = rq -> FieldRuleScopes.fromAppContext(rq, "region", "site");

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu =
        TestMateu.withUisAndBeans(List.of(STORE, SCOPES), ScopedCustomer.class, ScopedRuled.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  private static UIIncrementDto load(
      String route, Class<?> type, Map<String, Object> appState, String actionId) {
    return run(route, type, appState, actionId, Map.of());
  }

  private static UIIncrementDto run(
      String route,
      Class<?> type,
      Map<String, Object> appState,
      String actionId,
      Map<String, Object> state) {
    return mateu.run(
        RunActionRqDto.builder()
            .route(route)
            .serverSideType(type.getName())
            .actionId(actionId)
            .initiatorComponentId("app")
            .componentState(state)
            .appState(appState)
            .parameters(Map.of())
            .build());
  }

  private static ServerSideComponentDto component(UIIncrementDto increment) {
    return (ServerSideComponentDto) increment.fragments().get(0).component();
  }

  private static Map<String, FormFieldDto> fields(UIIncrementDto increment) {
    var out = new LinkedHashMap<String, FormFieldDto>();
    FieldKindsSyncTest.collect(component(increment), FormFieldDto.class)
        .forEach(f -> out.put(f.fieldId(), f));
    return out;
  }

  private static List<String> validatedFields(UIIncrementDto increment) {
    return component(increment).validations().stream().map(ValidationDto::fieldId).toList();
  }

  private static Map<String, Object> customer() {
    var state = new HashMap<String, Object>();
    state.put("name", "Ada");
    state.put("email", "ada@example.com");
    state.put("taxId", "");
    state.put("loyaltyNumber", "L-9");
    state.put("discount", "99");
    return state;
  }

  private static MessageDto message(UIIncrementDto increment) {
    assertThat(increment.messages()).hasSize(1);
    return increment.messages().get(0);
  }

  @Test
  void theGlobalScopeAppliesWithNoContext() {
    var increment = load("/scoped-customer", ScopedCustomer.class, Map.of(), "");
    var fields = fields(increment);

    assertThat(fields.get("discount").readOnly()).isTrue();
    assertThat(fields.get("taxId").required()).isFalse();
    assertThat(fields.get("email").required()).isTrue();
    assertThat(fields).containsKey("loyaltyNumber").doesNotContainKey("internalNote");
    assertThat(fields.get("code").readOnly()).isTrue();
    assertThat(validatedFields(increment)).containsExactly("email");
  }

  @Test
  void aRegionHidesAFieldAndRelaxesARequiredOne() {
    var increment = load("/scoped-customer", ScopedCustomer.class, Map.of("region", "NORTH"), "");
    var fields = fields(increment);

    assertThat(fields).doesNotContainKey("loyaltyNumber");
    assertThat(fields.get("email").required()).isFalse();
    assertThat(validatedFields(increment)).doesNotContain("email");
    // inherited from global
    assertThat(fields.get("discount").readOnly()).isTrue();
  }

  @Test
  void theMostSpecificScopeWins() {
    var increment =
        load(
            "/scoped-customer", ScopedCustomer.class, Map.of("region", "NORTH", "site", "BCN"), "");
    var fields = fields(increment);

    // the site shows what the region hides, and requires taxId
    assertThat(fields).containsKey("loyaltyNumber");
    assertThat(fields.get("taxId").required()).isTrue();
    assertThat(validatedFields(increment)).contains("taxId").doesNotContain("email");
    // the site lifts @ReadOnly and @Hidden
    assertThat(fields.get("code").readOnly()).isFalse();
    assertThat(fields).containsKey("internalNote");
    // still inherited: the region's email relaxation and the global read-only discount
    assertThat(fields.get("email").required()).isFalse();
    assertThat(fields.get("discount").readOnly()).isTrue();
  }

  @Test
  void theServerEnforcesARequiredOverride() {
    var refused =
        message(
            run(
                "/scoped-customer",
                ScopedCustomer.class,
                Map.of("site", "BCN"),
                "save",
                customer()));
    assertThat(refused.title()).isEqualTo("There are validation errors");
    assertThat(refused.text()).contains("• Tax id: Cannot be empty");

    // elsewhere taxId is optional
    assertThat(
            message(run("/scoped-customer", ScopedCustomer.class, Map.of(), "save", customer()))
                .text())
        .startsWith("saved");
  }

  @Test
  void theServerHonoursARelaxedRequiredField() {
    var state = customer();
    state.put("email", "");
    assertThat(
            message(run("/scoped-customer", ScopedCustomer.class, Map.of(), "save", state)).text())
        .contains("Email: Cannot be empty");
    assertThat(
            message(
                    run(
                        "/scoped-customer",
                        ScopedCustomer.class,
                        Map.of("region", "NORTH"),
                        "save",
                        state))
                .text())
        .startsWith("saved");
  }

  @Test
  void theClientCannotWriteAReadOnlyOrHiddenField() {
    // discount is read-only everywhere, loyaltyNumber hidden in NORTH: the posted values are
    // dropped
    assertThat(
            message(
                    run(
                        "/scoped-customer",
                        ScopedCustomer.class,
                        Map.of("region", "NORTH"),
                        "save",
                        customer()))
                .text())
        .isEqualTo("saved 0/null");
    // in BCN loyaltyNumber is shown again: it is an input, so it is written
    var state = customer();
    state.put("taxId", "B123");
    assertThat(
            message(
                    run(
                        "/scoped-customer",
                        ScopedCustomer.class,
                        Map.of("region", "NORTH", "site", "BCN"),
                        "save",
                        state))
                .text())
        .isEqualTo("saved 0/L-9");
  }

  @Test
  void anOverridePinsItselfOverACompetingClientRule() {
    var global = component(load("/scoped-ruled", ScopedRuled.class, Map.of(), ""));
    assertThat(global.rules()).hasSize(1);

    var bcn = component(load("/scoped-ruled", ScopedRuled.class, Map.of("site", "BCN"), ""));
    assertThat(bcn.rules()).hasSize(2);
    RuleDto pin = bcn.rules().get(1);
    assertThat(pin.fieldName()).isEqualTo("taxId");
    assertThat(pin.fieldAttribute()).hasToString("required");
    assertThat(pin.expression()).isEqualTo("true");
  }

  @Test
  void eachAttributeIsInheritedOnItsOwn() {
    var store =
        (FieldOverrideStore)
            (viewId, chain) ->
                List.of(
                    new FieldOverride("global", "f", true, false, null),
                    new FieldOverride("site:A", "f", null, true, null),
                    new FieldOverride("user:ann", "f", false, null, true),
                    new FieldOverride("site:OTHER", "f", null, null, false));
    var resolved =
        io.mateu.core.domain.FieldRuleOverridesTestAccess.resolve(
                store, "V", List.of("global", "site:A"))
            .get("f");
    assertThat(resolved.required()).isTrue();
    assertThat(resolved.visible()).isTrue();
    assertThat(resolved.visibleScope()).isEqualTo("site:A");
    assertThat(resolved.readOnly()).isNull();

    var forAnn =
        io.mateu.core.domain.FieldRuleOverridesTestAccess.resolve(
                store, "V", List.of("global", "site:A", "user:ann"))
            .get("f");
    assertThat(forAnn.required()).isFalse();
    assertThat(forAnn.readOnly()).isTrue();
    assertThat(forAnn.requiredScope()).isEqualTo("user:ann");
  }
}
