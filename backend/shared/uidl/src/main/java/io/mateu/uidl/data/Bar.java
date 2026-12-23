package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;
import lombok.Builder;

/**
 * A bar drawn in a listing cell, on a scale from 0 to {@code scale}: a block from {@code start} to
 * {@code start + length}, in a tone. One row's span on a shared time axis (a trace's waterfall: the
 * span's offset and duration, the whole trace as the scale), a share of a total, a progress.
 *
 * <p>A row field typed {@code Bar} is a {@code bar} column; every renderer draws the same block
 * (left = start / scale, width = length / scale, clamped to the track, at least a hairline) with
 * the label as its text alternative.
 *
 * @param start where the block starts, in the scale's units (0 = the left edge)
 * @param length how long the block is, in the same units
 * @param scale the whole track, in the same units; 0 or less = 100
 * @param tone success | warning | danger | info | neutral; null = the accent colour
 * @param label what the bar says to a screen reader and in its tooltip ("+2593 ms · 3.7 s"); null =
 *     the renderers write "start – end / scale"
 */
@Experimental("bar cells (3.4)")
@Builder
public record Bar(double start, double length, double scale, String tone, String label) {

  /**
   * A block from {@code start} for {@code length}, on a scale of {@code scale}, in the accent
   * colour.
   */
  public static Bar of(double start, double length, double scale) {
    return new Bar(start, length, scale, null, null);
  }

  /** A progress or a share: a block from 0 to {@code percent}, on a scale of 100. */
  public static Bar percent(double percent) {
    return new Bar(0, percent, 100, null, null);
  }

  /** The same bar in another tone. */
  public Bar withTone(String tone) {
    return new Bar(start, length, scale, tone, label);
  }

  /** The same bar with another text alternative. */
  public Bar withLabel(String label) {
    return new Bar(start, length, scale, tone, label);
  }
}
