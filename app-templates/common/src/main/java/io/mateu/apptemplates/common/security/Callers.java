package io.mateu.apptemplates.common.security;

import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

/**
 * The caller of the current request. Read from what the hosting framework authenticated (the
 * servlet principal and its roles), else — in a template running on sample data — the demo user
 * ({@link DemoIdentity}). Mateu does not authenticate, and neither does a template.
 */
public final class Callers {

  private static final AtomicReference<Caller> DEMO = new AtomicReference<>();

  private Callers() {}

  /** Set by {@link DemoIdentity} when the demo user is on. */
  static void demo(Caller caller) {
    DEMO.set(caller);
  }

  public static Caller current() {
    var request = request();
    if (request != null && request.getUserPrincipal() != null) {
      var roles =
          List.of("admin", "auditor", "operator", "member").stream()
              .filter(r -> request.isUserInRole(r) || request.isUserInRole("ROLE_" + r))
              .toList();
      return new Caller(request.getUserPrincipal().getName(), roles);
    }
    var demo = DEMO.get();
    return demo != null ? demo : Caller.ANONYMOUS;
  }

  public static String authorization() {
    var request = request();
    return request == null ? null : request.getHeader("Authorization");
  }

  private static HttpServletRequest request() {
    return RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes a
        ? a.getRequest()
        : null;
  }
}
