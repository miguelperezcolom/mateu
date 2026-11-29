package io.mateu.uidl.offline;

import io.mateu.uidl.annotations.Experimental;

/**
 * When a device downloads an offline dataset: as soon as the UI is opened online ({@code ALWAYS},
 * the default), only on an unmetered network ({@code WIFI_ONLY}: big catalogues), or the first time
 * one of its screens is opened online ({@code ON_DEMAND}: rarely used reference data).
 */
@Experimental("offline sync (3.x)")
public enum Preload {
  ALWAYS,
  WIFI_ONLY,
  ON_DEMAND
}
