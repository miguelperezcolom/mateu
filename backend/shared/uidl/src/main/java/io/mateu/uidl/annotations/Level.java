package io.mateu.uidl.annotations;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * What the view model of a route is as a level of the navigation path — a {@link
 * LevelKind#COLLECTION collection} or a {@link LevelKind#RECORD record} — for the trail (the
 * breadcrumb of the levels the user navigated). A route's {@code kind:} in {@code routes.yaml} wins
 * over it; without either, a route whose last segment is a path parameter is a record and any other
 * a collection. The level's name in the trail is its {@code @Title} (the route's {@code title:}
 * wins).
 */
@Retention(RetentionPolicy.RUNTIME)
@Target({ElementType.TYPE, ElementType.ANNOTATION_TYPE})
@Documented
@Experimental("navigating datasets in depth (since 3.0)")
public @interface Level {

  /** The kind of level. */
  LevelKind value();
}
