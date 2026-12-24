package io.mateu.core.application;

import static org.junit.jupiter.api.Assertions.assertEquals;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.UI;
import java.util.Map;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** What a page keeps from its user in an object of its own never goes without its id. */
class PagePartIdSyncTest {

  private static final ObjectMapper JSON = new ObjectMapper();

  public static class Account {
    public Long id;
    public String name;

    @EyesOnly(roles = "boss")
    public String pin = "none";

    static Account ana() {
      var ana = new Account();
      ana.id = 1L;
      ana.name = "Ana";
      ana.pin = "HUSH1";
      return ana;
    }
  }

  static String seen;

  @UI("/page-part")
  public static class Page {
    public Account account = Account.ana();

    @Button
    public void pay() {
      seen = account == null ? "null" : account.id + "/" + account.name + "/" + account.pin;
    }
  }

  @ParameterizedTest(name = "{0}")
  @CsvSource(
      delimiter = '|',
      value = {
        "{'name':'Zoe'}|1/Zoe/HUSH1",
        "{'id':null,'name':'Zoe'}|1/Zoe/HUSH1",
        "{'id':'','name':'Zoe'}|1/Zoe/HUSH1",
        "{'id':0,'name':'Zoe'}|1/Zoe/HUSH1",
        "{'id':1,'name':'Ana'}+account-id=|1/Ana/HUSH1",
        "{'id':1,'name':'Ana'}+account-name=Zoe|1/Zoe/HUSH1",
        "{'id':1,'name':'Zoe','pin':'F'}|1/Zoe/HUSH1",
        "{'id':'01','name':'Zoe'}|1/Zoe/HUSH1",
        "{'id':2,'name':'Zoe','pin':'F'}|2/Zoe/none",
      })
  void itsIdComesBackWithIt(String account, String is) throws Exception {
    seen = "not run";
    try (var mateu = TestMateu.withUis(Page.class)) {
      var parts = account.split("\\+");
      var state = new java.util.HashMap<String, Object>();
      state.put("account", JSON.readValue(parts[0].replace('\'', '"'), Map.class));
      if (parts.length > 1) {
        var typed = parts[1].split("=", -1);
        state.put(typed[0], typed[1]);
      }
      var answer =
          mateu.run(
              RunActionRqDto.builder()
                  .route("/page-part")
                  .consumedRoute("/page-part")
                  .serverSideType(Page.class.getName())
                  .actionId("pay")
                  .initiatorComponentId("x")
                  .componentState(state)
                  .parameters(Map.of())
                  .build(),
              TestIdentities.headersWithRoles("staff"));
      assertEquals(is, seen, "" + answer);
    }
  }
}
