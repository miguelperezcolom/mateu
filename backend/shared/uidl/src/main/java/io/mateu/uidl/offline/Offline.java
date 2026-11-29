package io.mateu.uidl.offline;

import io.mateu.uidl.annotations.Experimental;
import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * Makes a screen offline-capable by binding it to an {@link OfflineDataset}: an {@code AutoCrud}
 * (or a capability listing) annotated with it keeps working on a device without connection — its
 * listing, search, record pages, create, edit and delete are answered from the device's copy.
 */
@Experimental("offline sync (3.x)")
@Documented
@Retention(RetentionPolicy.RUNTIME)
@Target({ElementType.TYPE, ElementType.ANNOTATION_TYPE})
public @interface Offline {

  /** The {@link OfflineDataset#name()} the screen works on. */
  String dataset();
}
