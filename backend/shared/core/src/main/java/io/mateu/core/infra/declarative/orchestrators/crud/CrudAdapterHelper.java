package io.mateu.core.infra.declarative.orchestrators.crud;

import static io.mateu.core.domain.BasicTypeChecker.isBasic;
import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;

import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.MateuInstanceFactory;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Modifier;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

public class CrudAdapterHelper {

  public static <T> T toView(HttpRequest httpRequest, Class<T> viewClass) {
    var map = viewState(httpRequest);
    reduce("", map, viewClass);
    // a record of the request's state: whose lists it embeds is not the request's to say
    return io.mateu.core.infra.security.PageScope.fromServer(
        getInstance(
            io.mateu.core.infra.security.PageScope.recordState(viewClass, map, httpRequest),
            viewClass,
            httpRequest),
        httpRequest);
  }

  /** The values of the page an action came from: its own state when it bubbled, else the crud's. */
  public static Map<String, Object> viewState(HttpRequest httpRequest) {
    var parameters = httpRequest.runActionRq().parameters();
    if (parameters != null && parameters.containsKey("initiatorState")) {
      return (Map<String, Object>) parameters.get("initiatorState");
    }
    return new HashMap<>(httpRequest.runActionRq().componentState());
  }

  private static <T> T getInstance(
      Map<String, Object> data, Class<T> type, HttpRequest httpRequest) {
    T value = null;
    try {
      value = MateuInstanceFactory.newInstance(type, data, httpRequest);
    } catch (NotSaved refused) {
      throw refused; // nothing says which one an object of it is
    } catch (Exception e) {
    }
    if (value == null) {
      try {
        var constructor = type.getDeclaredConstructor();
        if (!Modifier.isPublic(constructor.getModifiers())) constructor.setAccessible(true);
        return constructor.newInstance();
      } catch (InvocationTargetException e) {
        var cause = e.getCause() != null ? e.getCause() : e;
        if (cause instanceof RuntimeException re) {
          throw re;
        }
        if (cause instanceof Error err) {
          throw err;
        }
        throw new RuntimeException(cause);
      } catch (ReflectiveOperationException e) {
        throw new RuntimeException("Cannot instantiate " + type.getName(), e);
      }
    }
    return value;
  }

  public static void reduce(String prefix, Map<String, Object> map, Class<?> type) {
    getAllFields(type).stream()
        .filter(field -> !Modifier.isFinal(field.getModifiers()))
        .filter(
            field ->
                !isBasic(field.getType())
                    && !field.getType().isEnum()
                    && !List.class.isAssignableFrom(field.getType()))
        .forEach(
            field -> {
              reduce(prefix + field.getName() + "-", map, field.getType());
            });
    if (!"".equals(prefix)) {
      map.put(
          prefix.substring(0, prefix.length() - 1),
          map.entrySet().stream()
              .filter(entry -> entry.getKey().startsWith(prefix))
              .filter(entry -> entry.getValue() != null)
              .collect(
                  Collectors.toMap(
                      entry -> entry.getKey().substring(prefix.length()), Map.Entry::getValue)));
    }
  }

  public static String getEntityName(Object item) {
    return EntityFieldInspector.getEntityName(item);
  }

  public static String getIdField(Class<?> entityClass) {
    return EntityFieldInspector.getIdField(entityClass);
  }
}
