package io.mateu.apptemplates.opsconsole.model;

/** A variable of a run (child {@code runs/{id}/variables}), its value as text. */
public record RunVariable(String name, String value, String type) {}
