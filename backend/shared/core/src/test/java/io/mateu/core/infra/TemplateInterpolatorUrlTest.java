package io.mateu.core.infra;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.Map;
import java.util.function.Function;
import org.junit.jupiter.api.Test;

/**
 * URL templates encode what they substitute, by position, so a value from the client state cannot
 * steer the request. The same cases are pinned in libs/mateu (interpolateUrl.test.ts), .NET
 * (UrlTemplateTests) and Python (test_url_template.py) — both legs must reach the same URL.
 */
class TemplateInterpolatorUrlTest {

  private static final Function<String, String> SECRETS =
      k ->
          switch (k) {
            case "BASE" -> "https://api.example.com/v1";
            case "KEY" -> "a&b=c d";
            default -> null;
          };

  private static String url(String template, Map<String, Object> state) {
    return TemplateInterpolator.interpolateUrl(template, state, SECRETS);
  }

  @Test
  void aPathValueCannotAddSegmentsOrAQuery() {
    assertThat(url("https://api.example.com/people/${state.id}", Map.of("id", "1/../../admin?x=")))
        .isEqualTo("https://api.example.com/people/1%2F..%2F..%2Fadmin%3Fx%3D");
  }

  @Test
  void aQueryValueCannotAddParameters() {
    assertThat(url("/search?q=${state.q}&page=1", Map.of("q", "a b&page=99#frag")))
        .isEqualTo("/search?q=a%20b%26page%3D99%23frag&page=1");
  }

  @Test
  void unicodeAndReservedCharactersAreEncodedTheSameEverywhere() {
    assertThat(url("/x/${state.v}", Map.of("v", "Ñandú !'()*~._-")))
        .isEqualTo("/x/%C3%91and%C3%BA%20%21%27%28%29%2A~._-");
  }

  @Test
  void aSecretInTheQueryIsEncodedToo() {
    assertThat(url("https://h/x?key=${secret.KEY}", Map.of()))
        .isEqualTo("https://h/x?key=a%26b%3Dc%20d");
  }

  @Test
  void aConfiguredOriginIsSubstitutedRaw() {
    assertThat(url("${secret.BASE}/people/${state.id}", Map.of("id", 7)))
        .isEqualTo("https://api.example.com/v1/people/7");
  }

  @Test
  void clientStateCannotExtendAConfiguredHost() {
    // the configured base names a HOST and no path: what follows it without a "/" is still the
    // authority, so a value there picked the host (".evil.example" survives path encoding whole)
    Function<String, String> secrets = k -> "HOST".equals(k) ? "https://api.example.com" : null;
    assertThatThrownBy(
            () ->
                TemplateInterpolator.interpolateUrl(
                    "${secret.HOST}${state.x}", Map.of("x", ".evil.example"), secrets))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(
            () ->
                TemplateInterpolator.interpolateUrl(
                    "${secret.HOST}:${state.port}", Map.of("port", "22"), secrets))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(
            () ->
                TemplateInterpolator.interpolateUrl(
                    "${secret.HOST}.${route.tld}/x", Map.of(), Map.of("tld", "evil"), secrets))
        .isInstanceOf(IllegalArgumentException.class);
    // a base that already carries a path keeps taking a value right after it
    assertThat(url("${secret.BASE}${state.x}", Map.of("x", "-beta"))).endsWith("/v1-beta");
    assertThat(
            TemplateInterpolator.interpolateUrl(
                "${secret.HOST}/people/${state.id}", Map.of("id", 7), secrets))
        .isEqualTo("https://api.example.com/people/7");
    assertThat(
            TemplateInterpolator.interpolateUrl(
                "${secret.HOST}?q=${state.q}", Map.of("q", "a b"), secrets))
        .isEqualTo("https://api.example.com?q=a%20b");
  }

  @Test
  void clientStateCannotChooseTheOrigin() {
    assertThatThrownBy(() -> url("${state.base}/people", Map.of("base", "http://169.254.169.254")))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> url("https://${state.host}/people", Map.of("host", "evil")))
        .isInstanceOf(IllegalArgumentException.class);
    // every other spelling that reads the state is refused too, not only `state.`
    for (var spelling :
        java.util.List.of(
            "${String(state.host)}", "${(state.host)}", "${state['host']}", "${host}")) {
      assertThatThrownBy(() -> url(spelling + "/p", Map.of("host", "http://evil")))
          .as(spelling)
          .isInstanceOf(IllegalArgumentException.class);
    }
  }

  @Test
  void aDotSegmentIsRefusedInThePath() {
    assertThatThrownBy(() -> url("/people/${state.id}", Map.of("id", "..")))
        .isInstanceOf(IllegalArgumentException.class);
    // in the query a dot is just a dot
    assertThat(url("/people?id=${state.id}", Map.of("id", ".."))).isEqualTo("/people?id=..");
  }

  @Test
  void missingValuesAndTemplatesWithoutPlaceholders() {
    assertThat(url("/people/${state.missing}", Map.of())).isEqualTo("/people/");
    assertThat(url("https://h/x", Map.of())).isEqualTo("https://h/x");
    assertThat(url(null, Map.of())).isEmpty();
  }

  @Test
  void anExplicitEncodeURIComponentIsNotEncodedTwice() {
    // the form demo-starwars' sources.yaml uses everywhere: encoded once, like `${state.x}`
    assertThat(
            url(
                "https://api.example.com/art?type=${encodeURIComponent(state.type)}",
                Map.of("type", "Painting,Photograph")))
        .isEqualTo("https://api.example.com/art?type=Painting%2CPhotograph");
    // a multi-select's list, as the browser's encodeURIComponent stringifies it
    assertThat(
            url(
                "https://api.example.com/art?type=${encodeURIComponent(state.type)}",
                Map.of("type", java.util.List.of("Painting", "Photograph"))))
        .isEqualTo("https://api.example.com/art?type=Painting%2CPhotograph");
    assertThat(
            url(
                "https://api.example.com/m?search=${encodeURIComponent(state.q ?? '')}",
                Map.of("q", "Sample Return")))
        .isEqualTo("https://api.example.com/m?search=Sample%20Return");
    assertThat(
            url("https://api.example.com/m?search=${encodeURIComponent(state.q ?? '')}", Map.of()))
        .isEqualTo("https://api.example.com/m?search=");
    // in the path too, and a dot segment is still refused through the call
    assertThat(url("/people/${encodeURIComponent(state.id)}", Map.of("id", "a/b")))
        .isEqualTo("/people/a%2Fb");
    assertThatThrownBy(() -> url("/people/${encodeURIComponent(state.id)}", Map.of("id", "..")))
        .isInstanceOf(IllegalArgumentException.class);
    // two calls in one expression are not ONE call: that value is encoded where it lands
    assertThat(
            TemplateInterpolator.encodeCallArgument(
                "encodeURIComponent(a) + encodeURIComponent(b)"))
        .isNull();
    assertThat(TemplateInterpolator.encodeCallArgument("encodeURIComponent(f(a, ')'))"))
        .isEqualTo("f(a, ')')");
  }

  @Test
  void aFallbackResolvesLikeTheBrowser() {
    assertThat(url("/p?page=${state.page ?? 0}&size=${state.size ?? 20}", Map.of("page", 3)))
        .isEqualTo("/p?page=3&size=20");
  }

  @Test
  void aMoneyValueLandsAsItsAmount() {
    var price = Map.<String, Object>of("value", 12500000, "currency", "EUR", "locale", "es-ES");
    assertThat(url("/x?min=${state.price}&cur=${state.price.currency}", Map.of("price", price)))
        .isEqualTo("/x?min=12500000&cur=EUR");
  }
}
