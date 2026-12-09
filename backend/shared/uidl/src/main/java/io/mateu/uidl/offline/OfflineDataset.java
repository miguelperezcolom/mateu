package io.mateu.uidl.offline;

import io.mateu.uidl.annotations.Experimental;
import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * Declares a {@link SyncSource} bean as an offline dataset: a named collection of records of one
 * type that a device may hold, change without connection and synchronise later.
 *
 * <pre>{@code
 * @OfflineDataset(name = "work-orders", direction = SyncDirection.BOTH, keepFor = "7d")
 * @Service
 * public class WorkOrdersSync extends CrudStoreSyncSource<WorkOrder> { … }
 * }</pre>
 *
 * The {@code name} is a storage key on every device that ever held the dataset: keep it stable.
 */
@Experimental("offline sync (3.x)")
@Documented
@Retention(RetentionPolicy.RUNTIME)
@Target({ElementType.TYPE, ElementType.ANNOTATION_TYPE})
public @interface OfflineDataset {

  /** The dataset's global, stable id. */
  String name();

  /** Which way its records travel. */
  SyncDirection direction();

  /** The record's key field; blank = the {@code @PrimaryKey} field, else the field {@code id}. */
  String key() default "";

  /** What a device does with a conflicting change ({@link SyncDirection#BOTH} only). */
  ConflictPolicy conflicts() default ConflictPolicy.ASK;

  /**
   * How long the local copy stays usable without a successful pull: an ISO-8601 duration ({@code
   * PT12H}) or a short form ({@code 7d}, {@code 12h}, {@code 30m}); blank = no limit.
   */
  String keepFor() default "";

  /** Whether a copy older than {@link #keepFor()} may no longer be edited. */
  boolean refuseStale() default false;

  /** {@link SyncDirection#UP} only: keep a record on the device after the server accepted it. */
  boolean keepAfterPush() default false;

  /** Whether signing out deletes the device's copy (by default it is kept, locked). */
  boolean wipeOnSignOut() default false;

  /** The most records the server sends one device. */
  int maxRecords() default 10000;

  /** {@code UP}/{@code BOTH}: the String fields holding {@code mateu-file:} values (photos…). */
  String[] fileFields() default {};

  /** When a device downloads it. */
  Preload preload() default Preload.ALWAYS;

  /**
   * What it answers locally besides its own screens: record types or {@code LookupOptionsSupplier}
   * classes whose lookups (a {@code @Lookup} field of an offline screen) are answered from this
   * dataset's copy on the device. A lookup no dataset covers is reported at startup.
   */
  Class<?>[] covers() default {};
}
