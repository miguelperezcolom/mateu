package io.mateu.core.application.security;

import io.mateu.uidl.fluent.Component;

/**
 * A {@link io.mateu.uidl.data.ComponentRef} under an access key that keeps the caller from changing
 * what it holds: what it stands for is drawn read-only. Only {@link YamlAccess} makes one.
 */
public record FixedComponentRef(String ref) implements Component {
  public static final String TYPE = "FixedComponentRef";
}
