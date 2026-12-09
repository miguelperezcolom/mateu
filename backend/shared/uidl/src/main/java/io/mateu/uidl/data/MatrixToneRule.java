package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;

/**
 * A tone a {@link MatrixGrid} cell takes when an expression holds, evaluated in the browser as the
 * user types ({@code value} — a number when it reads as one —, {@code row}, {@code column} in
 * scope): {@code new MatrixToneRule("value < 0", "danger")}. The first matching rule wins over the
 * cell's own tone.
 */
@Experimental("matrix grid wave 2 (since 3.0)")
public record MatrixToneRule(String when, String tone) {}
