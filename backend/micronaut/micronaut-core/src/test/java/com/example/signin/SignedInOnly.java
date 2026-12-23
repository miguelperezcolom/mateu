package com.example.signin;

import io.micronaut.core.async.publisher.Publishers;
import io.micronaut.http.HttpMethod;
import io.micronaut.http.HttpRequest;
import io.micronaut.security.authentication.Authentication;
import io.micronaut.security.rules.SecurityRule;
import io.micronaut.security.rules.SecurityRuleResult;
import jakarta.inject.Singleton;
import java.util.List;
import org.reactivestreams.Publisher;

@Singleton
public class SignedInOnly implements SecurityRule<HttpRequest<?>> {

  @Override
  public int getOrder() {
    return 100; // after @Secured and Micronaut's own rule for the management endpoints
  }

  @Override
  public Publisher<SecurityRuleResult> check(HttpRequest<?> request, Authentication caller) {
    var open =
        List.of(HttpMethod.GET, HttpMethod.HEAD, HttpMethod.OPTIONS).contains(request.getMethod())
            || request.getPath().startsWith("/mateu/auth/bff/");
    return Publishers.just(
        open || caller != null ? SecurityRuleResult.ALLOWED : SecurityRuleResult.UNKNOWN);
  }
}
