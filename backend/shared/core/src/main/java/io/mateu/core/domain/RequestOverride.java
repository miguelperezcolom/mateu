package io.mateu.core.domain;

import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.reflect.InvocationHandler;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Proxy;

/**
 * {@code httpRequest} as it is, except that it carries {@code rq} as its action request — what a
 * guard narrowed (a listing search's bounded page, a save's writable state) is what the code it
 * hands the request to reads, through {@code runActionRq()} and through every default method built
 * on it ({@code getComponentState}, {@code getInt}, {@code getInitiatorState}…). The adapters keep
 * the request they were built with in a field, so storing a new one as an attribute would not do.
 */
public final class RequestOverride {

  private RequestOverride() {}

  /** {@code rq} with another component state and parameters (null keeps the request's own). */
  public static RunActionRqDto copy(
      RunActionRqDto rq,
      java.util.Map<String, Object> componentState,
      java.util.Map<String, Object> parameters) {
    return new RunActionRqDto(
        componentState != null ? componentState : rq.componentState(),
        rq.appState(),
        parameters != null ? parameters : rq.parameters(),
        rq.initiatorComponentId(),
        rq.consumedRoute(),
        rq.actionId(),
        rq.route(),
        rq.serverSideType(),
        rq.serverSideComponentRoute(),
        rq.knownStructureHash(),
        rq.embeddedChrome(),
        rq.origin());
  }

  /** {@code rq} with its addresses as {@code form} gives them. */
  public static RunActionRqDto withAddresses(
      RunActionRqDto rq, java.util.function.UnaryOperator<String> form) {
    return new RunActionRqDto(
        rq.componentState(),
        rq.appState(),
        rq.parameters(),
        rq.initiatorComponentId(),
        form.apply(rq.consumedRoute()),
        rq.actionId(),
        form.apply(rq.route()),
        rq.serverSideType(),
        form.apply(rq.serverSideComponentRoute()),
        rq.knownStructureHash(),
        rq.embeddedChrome(),
        rq.origin());
  }

  public static HttpRequest withRunActionRq(HttpRequest httpRequest, RunActionRqDto rq) {
    if (httpRequest == null || rq == null) {
      return httpRequest;
    }
    InvocationHandler handler =
        (proxy, method, args) -> {
          if ("runActionRq".equals(method.getName()) && method.getParameterCount() == 0) {
            return rq;
          }
          if (method.isDefault() && !overriddenBy(httpRequest, method)) {
            // default methods read runActionRq() through the proxy, so they see the override; one
            // the adapter implements itself (its principal, its address…) stays the adapter's
            return InvocationHandler.invokeDefault(proxy, method, args);
          }
          try {
            return method.invoke(httpRequest, args);
          } catch (InvocationTargetException e) {
            throw e.getCause();
          }
        };
    return (HttpRequest)
        Proxy.newProxyInstance(
            HttpRequest.class.getClassLoader(),
            new Class<?>[] {HttpRequest.class},
            new Layer(httpRequest, handler));
  }

  /**
   * {@code httpRequest} for something done aside: what is said there of the request (its
   * attributes) stays there.
   */
  public static HttpRequest apart(HttpRequest httpRequest) {
    var own = new java.util.HashMap<String, Object>();
    InvocationHandler handler =
        (proxy, method, args) -> {
          if ("setAttribute".equals(method.getName()) && args != null && args.length == 2) {
            own.put((String) args[0], args[1]);
            return null;
          }
          if ("getAttribute".equals(method.getName())
              && args != null
              && args.length == 1
              && own.containsKey(args[0])) {
            return own.get(args[0]);
          }
          if (method.isDefault() && !overriddenBy(httpRequest, method)) {
            return InvocationHandler.invokeDefault(proxy, method, args);
          }
          try {
            return method.invoke(httpRequest, args);
          } catch (InvocationTargetException e) {
            throw e.getCause();
          }
        };
    return (HttpRequest)
        Proxy.newProxyInstance(
            HttpRequest.class.getClassLoader(),
            new Class<?>[] {HttpRequest.class},
            new Layer(httpRequest, handler));
  }

  /** A request over another one: says which, or a second narrowing was not seen (see below). */
  private record Layer(HttpRequest under, InvocationHandler answers) implements InvocationHandler {
    @Override
    public Object invoke(Object proxy, java.lang.reflect.Method method, Object[] args)
        throws Throwable {
      return answers.invoke(proxy, method, args);
    }
  }

  /**
   * Whether the ADAPTER implements {@code method} itself. A proxy declares every method, the
   * default ones too: asked of the layer under, each looked like the adapter's own, and {@code
   * getComponentState} then read the state of the first narrowing and not of the last.
   */
  private static boolean overriddenBy(HttpRequest httpRequest, java.lang.reflect.Method method) {
    while (Proxy.isProxyClass(httpRequest.getClass())
        && Proxy.getInvocationHandler(httpRequest) instanceof Layer layer) {
      httpRequest = layer.under();
    }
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
