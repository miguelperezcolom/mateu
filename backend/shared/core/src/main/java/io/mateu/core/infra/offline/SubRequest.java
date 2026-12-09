package io.mateu.core.infra.offline;

import io.mateu.core.infra.idempotency.IdempotencyKeys;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.reflect.InvocationHandler;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Proxy;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * The request an offline pack sends itself for one of its screens: the caller's request (same
 * identity, headers, address) with its own action request and its own attributes, so what the
 * nested load records on the request (its observation, its idempotency state) never touches the
 * pack's own. No idempotency key travels: a load runs every time.
 */
final class SubRequest {

  private SubRequest() {}

  static HttpRequest of(HttpRequest original, RunActionRqDto rq, boolean template) {
    Map<String, Object> attributes = new HashMap<>();
    copy(original, attributes, "baseUrl");
    copy(original, attributes, "uriPrefix");
    if (template) {
      attributes.put(OfflineTemplates.ATTRIBUTE, Boolean.TRUE);
    }
    attributes.put("payload_run_action_rq", rq);
    InvocationHandler handler =
        (proxy, method, args) -> {
          var name = method.getName();
          if ("getAttribute".equals(name) && args != null && args.length == 1) {
            return attributes.get(String.valueOf(args[0]));
          }
          if ("setAttribute".equals(name) && args != null && args.length == 2) {
            if (args[1] == null) {
              attributes.remove(String.valueOf(args[0]));
            } else {
              attributes.put(String.valueOf(args[0]), args[1]);
            }
            return null;
          }
          if ("runActionRq".equals(name) && method.getParameterCount() == 0) {
            return rq;
          }
          if (("getHeaderValue".equals(name) || "getHeaderValues".equals(name))
              && args != null
              && args.length == 1
              && IdempotencyKeys.HEADER.equalsIgnoreCase(String.valueOf(args[0]))) {
            return "getHeaderValue".equals(name) ? null : List.of();
          }
          if (method.isDefault() && !overriddenBy(original, method)) {
            return InvocationHandler.invokeDefault(proxy, method, args);
          }
          try {
            return method.invoke(original, args);
          } catch (InvocationTargetException e) {
            throw e.getCause();
          }
        };
    return (HttpRequest)
        Proxy.newProxyInstance(
            HttpRequest.class.getClassLoader(), new Class<?>[] {HttpRequest.class}, handler);
  }

  private static void copy(HttpRequest from, Map<String, Object> to, String key) {
    try {
      var value = from.getAttribute(key);
      if (value != null) {
        to.put(key, value);
      }
    } catch (RuntimeException ignored) {
      // a request with no attribute storage
    }
  }

  private static boolean overriddenBy(HttpRequest httpRequest, java.lang.reflect.Method method) {
    try {
      return httpRequest
              .getClass()
              .getMethod(method.getName(), method.getParameterTypes())
              .getDeclaringClass()
          != method.getDeclaringClass();
    } catch (NoSuchMethodException e) {
      return false;
    }
  }
}
