package io.mateu.apptemplates.common.backend;

import io.mateu.apptemplates.common.contract.AppTemplateContract;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Every port of one app template — the resources and the views of its contract — whichever way
 * they are answered (in-memory, HTTP, your own adapters). Screens look ports up here by contract
 * name.
 */
public final class Backend {

  private final AppTemplateContract contract;
  private final Map<String, ResourcePort<?>> ports;
  private final ViewPort views;

  public Backend(AppTemplateContract contract, Map<String, ResourcePort<?>> ports, ViewPort views) {
    this.contract = contract;
    this.ports = new LinkedHashMap<>(ports);
    this.views = views;
    for (var resource : contract.resources()) {
      if (!this.ports.containsKey(resource.name())) {
        throw new IllegalStateException(
            "The backend answers no port for the contract resource " + resource.name());
      }
    }
  }

  public AppTemplateContract contract() {
    return contract;
  }

  @SuppressWarnings("unchecked")
  public <T> ResourcePort<T> port(String name, Class<T> type) {
    var port = ports.get(name);
    if (port == null) {
      throw new IllegalArgumentException("No port for resource " + name);
    }
    if (!type.equals(port.type())) {
      throw new IllegalArgumentException(
          "Port " + name + " carries " + port.type().getName() + ", not " + type.getName());
    }
    return (ResourcePort<T>) port;
  }

  public ResourcePort<?> port(String name) {
    var port = ports.get(name);
    if (port == null) {
      throw new IllegalArgumentException("No port for resource " + name);
    }
    return port;
  }

  public ViewPort views() {
    return views;
  }

  public <T> T view(String name, Map<String, String> params, Class<T> type) {
    return views.view(name, params, type);
  }

  /** The same backend with one port replaced — how an app plugs its own adapter in. */
  public Backend with(ResourcePort<?> port) {
    var copy = new LinkedHashMap<>(ports);
    copy.put(port.name(), port);
    return new Backend(contract, copy, views);
  }
}
