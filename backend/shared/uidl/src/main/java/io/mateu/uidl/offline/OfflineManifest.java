package io.mateu.uidl.offline;

import io.mateu.uidl.annotations.Experimental;
import java.util.ArrayList;
import java.util.List;

/**
 * What an app takes offline, written in one place: the datasets a device downloads (and uploads)
 * and the screens that keep working on them. Authored as {@code specs/ui/offline.yaml} ({@code
 * type: Offline}, whose keys are this record's components) or returned by the app's {@link
 * OfflineManifestSupplier}.
 *
 * <pre>{@code
 * OfflineManifest.builder()
 *     .dataset(Dataset.down("products", ProductsSync.class).preload(Preload.WIFI_ONLY))
 *     .dataset(Dataset.both("work-orders", WorkOrders.class).keepFor("7d"))
 *     .screen("/work-orders", "work-orders")
 *     .build();
 * }</pre>
 *
 * @param mount the mount it serves ({@code /field}); blank = every mount (a project with one)
 * @param datasets the datasets
 * @param screens the offline-capable routes and their dataset
 */
@Experimental("offline sync (3.x)")
public record OfflineManifest(String mount, List<Dataset> datasets, List<Screen> screens) {

  /** The {@code type:} header of the YAML file. */
  public static final String TYPE = "Offline";

  public OfflineManifest {
    mount = mount != null ? mount : "";
    datasets = datasets != null ? List.copyOf(datasets) : List.of();
    screens = screens != null ? List.copyOf(screens) : List.of();
  }

  /** Starts a manifest. */
  public static Builder builder() {
    return new Builder();
  }

  /**
   * One dataset of the manifest. {@code source} names what serves it: a {@link SyncSource} bean
   * (its class name, or its simple name in lower camel case), a {@link SyncSource} class, or an
   * {@code AutoCrud} class (its store serves it). Unset attributes take the {@link OfflineDataset}
   * defaults.
   *
   * @param name the dataset's global, stable id
   * @param direction which way its records travel
   * @param source what serves it
   * @param key the record's key field (blank = {@code @PrimaryKey}, else {@code id})
   * @param conflicts what a device does with a conflicting change
   * @param keepFor how long a copy stays usable without a pull ({@code 7d}, {@code PT12H})
   * @param refuseStale whether a stale copy may no longer be edited
   * @param keepAfterPush UP only: keep a record on the device once accepted
   * @param wipeOnSignOut whether signing out deletes the copy
   * @param maxRecords the most records sent to one device (0 = 10000)
   * @param fileFields String fields holding {@code mateu-file:} values
   * @param preload when a device downloads it
   * @param covers class names whose lookups it answers (record types, lookup suppliers)
   * @param rest the REST sources serving it instead of {@code source} (YAML pages); null = none
   */
  public record Dataset(
      String name,
      SyncDirection direction,
      String source,
      String key,
      ConflictPolicy conflicts,
      String keepFor,
      boolean refuseStale,
      boolean keepAfterPush,
      boolean wipeOnSignOut,
      int maxRecords,
      List<String> fileFields,
      Preload preload,
      List<String> covers,
      RestBinding rest) {

    public Dataset {
      direction = direction != null ? direction : SyncDirection.DOWN;
      key = key != null ? key : "";
      conflicts = conflicts != null ? conflicts : ConflictPolicy.ASK;
      keepFor = keepFor != null ? keepFor : "";
      maxRecords = maxRecords > 0 ? maxRecords : 10000;
      fileFields = fileFields != null ? List.copyOf(fileFields) : List.of();
      preload = preload != null ? preload : Preload.ALWAYS;
      covers = covers != null ? List.copyOf(covers) : List.of();
    }

    /** A dataset served by {@code source} (no REST binding). */
    public Dataset(
        String name,
        SyncDirection direction,
        String source,
        String key,
        ConflictPolicy conflicts,
        String keepFor,
        boolean refuseStale,
        boolean keepAfterPush,
        boolean wipeOnSignOut,
        int maxRecords,
        List<String> fileFields,
        Preload preload,
        List<String> covers) {
      this(
          name,
          direction,
          source,
          key,
          conflicts,
          keepFor,
          refuseStale,
          keepAfterPush,
          wipeOnSignOut,
          maxRecords,
          fileFields,
          preload,
          covers,
          null);
    }

    /** A dataset served by the REST sources of {@code binding} (a YAML page's). */
    public static Dataset rest(String name, SyncDirection direction, RestBinding binding) {
      return new Dataset(
          name, direction, null, "", null, "", false, false, false, 0, null, null, null, binding);
    }

    private static Dataset of(String name, SyncDirection direction, String source) {
      return new Dataset(
          name, direction, source, "", null, "", false, false, false, 0, null, null, null);
    }

    /** A dataset devices hold read-only. */
    public static Dataset down(String name, Class<?> source) {
      return of(name, SyncDirection.DOWN, source.getName());
    }

    /** A dataset devices create records in and send. */
    public static Dataset up(String name, Class<?> source) {
      return of(name, SyncDirection.UP, source.getName());
    }

    /** A dataset devices hold, change and send. */
    public static Dataset both(String name, Class<?> source) {
      return of(name, SyncDirection.BOTH, source.getName());
    }

    /** This dataset with {@code key} as its key field. */
    public Dataset key(String key) {
      return new Dataset(
          name,
          direction,
          source,
          key,
          conflicts,
          keepFor,
          refuseStale,
          keepAfterPush,
          wipeOnSignOut,
          maxRecords,
          fileFields,
          preload,
          covers,
          rest);
    }

    /** This dataset with another conflict policy. */
    public Dataset conflicts(ConflictPolicy conflicts) {
      return new Dataset(
          name,
          direction,
          source,
          key,
          conflicts,
          keepFor,
          refuseStale,
          keepAfterPush,
          wipeOnSignOut,
          maxRecords,
          fileFields,
          preload,
          covers,
          rest);
    }

    /** This dataset kept usable that long without a pull. */
    public Dataset keepFor(String keepFor) {
      return new Dataset(
          name,
          direction,
          source,
          key,
          conflicts,
          keepFor,
          refuseStale,
          keepAfterPush,
          wipeOnSignOut,
          maxRecords,
          fileFields,
          preload,
          covers,
          rest);
    }

    /** This dataset refusing edits on a stale copy. */
    public Dataset refuseStale(boolean refuseStale) {
      return new Dataset(
          name,
          direction,
          source,
          key,
          conflicts,
          keepFor,
          refuseStale,
          keepAfterPush,
          wipeOnSignOut,
          maxRecords,
          fileFields,
          preload,
          covers,
          rest);
    }

    /** This (UP) dataset keeping accepted records on the device. */
    public Dataset keepAfterPush(boolean keepAfterPush) {
      return new Dataset(
          name,
          direction,
          source,
          key,
          conflicts,
          keepFor,
          refuseStale,
          keepAfterPush,
          wipeOnSignOut,
          maxRecords,
          fileFields,
          preload,
          covers,
          rest);
    }

    /** This dataset deleted from the device on sign-out. */
    public Dataset wipeOnSignOut(boolean wipeOnSignOut) {
      return new Dataset(
          name,
          direction,
          source,
          key,
          conflicts,
          keepFor,
          refuseStale,
          keepAfterPush,
          wipeOnSignOut,
          maxRecords,
          fileFields,
          preload,
          covers,
          rest);
    }

    /** This dataset sending at most that many records to a device. */
    public Dataset maxRecords(int maxRecords) {
      return new Dataset(
          name,
          direction,
          source,
          key,
          conflicts,
          keepFor,
          refuseStale,
          keepAfterPush,
          wipeOnSignOut,
          maxRecords,
          fileFields,
          preload,
          covers,
          rest);
    }

    /** This dataset with these file fields. */
    public Dataset fileFields(String... fileFields) {
      return new Dataset(
          name,
          direction,
          source,
          key,
          conflicts,
          keepFor,
          refuseStale,
          keepAfterPush,
          wipeOnSignOut,
          maxRecords,
          List.of(fileFields),
          preload,
          covers,
          rest);
    }

    /** This dataset downloaded when {@code preload} says. */
    public Dataset preload(Preload preload) {
      return new Dataset(
          name,
          direction,
          source,
          key,
          conflicts,
          keepFor,
          refuseStale,
          keepAfterPush,
          wipeOnSignOut,
          maxRecords,
          fileFields,
          preload,
          covers,
          rest);
    }

    /** This dataset answering the lookups of these record types / lookup suppliers. */
    public Dataset covers(Class<?>... types) {
      var names = new ArrayList<String>();
      for (var type : types) {
        names.add(type.getName());
      }
      return new Dataset(
          name,
          direction,
          source,
          key,
          conflicts,
          keepFor,
          refuseStale,
          keepAfterPush,
          wipeOnSignOut,
          maxRecords,
          fileFields,
          preload,
          names,
          rest);
    }
  }

  /**
   * An offline-capable screen: a route of the mount and the dataset it works on.
   *
   * @param route the route ({@code /work-orders})
   * @param dataset the dataset's name
   */
  public record Screen(String route, String dataset) {}

  /** Builds a manifest. */
  public static final class Builder {
    private String mount = "";
    private final List<Dataset> datasets = new ArrayList<>();
    private final List<Screen> screens = new ArrayList<>();

    private Builder() {}

    /** The mount it serves. */
    public Builder mount(String mount) {
      this.mount = mount;
      return this;
    }

    /** Adds a dataset. */
    public Builder dataset(Dataset dataset) {
      datasets.add(dataset);
      return this;
    }

    /** Adds an offline-capable screen. */
    public Builder screen(String route, String dataset) {
      screens.add(new Screen(route, dataset));
      return this;
    }

    /** The manifest. */
    public OfflineManifest build() {
      return new OfflineManifest(mount, datasets, screens);
    }
  }
}
