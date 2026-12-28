package io.mateu.explorer;

import io.mateu.explorer.catalog.Entry;
import java.util.ArrayList;
import java.util.List;

/**
 * The labels of an entry's examples when they are TABS: the examples of a component are the same
 * thing written in several ways, so one is seen at a time. Anywhere else they are variants to
 * compare (regular and compact) and stay one under another.
 */
public final class ExampleTabs {

  private ExampleTabs() {}

  /** One label per example, in the entry's order; empty when the examples are not tabs. */
  public static List<String> of(Entry entry) {
    if (!"components".equals(entry.area()) || entry.examples().size() < 2) {
      return List.of();
    }
    var labels = new ArrayList<String>();
    for (int i = 0; i < entry.examples().size(); i++) {
      var example = entry.examples().get(i);
      var files = entry.codeOf(i);
      labels.add(
          example.tab() != null
              ? example.tab()
              : files.isEmpty() ? example.title() : CodeTabs.kind(files.get(0)));
    }
    return labels;
  }

  /**
   * The code to read with an example: its own first of all and, where the examples are tabs, that of
   * the others that show the same thing (labelled with the language only, or with the same words
   * before the {@code ·}: "Groups · YAML", "Groups · annotations").
   */
  static List<Entry.CodeFile> code(Entry entry, int index) {
    var labels = of(entry);
    var files = new java.util.LinkedHashSet<>(entry.codeOf(index));
    for (int i = 0; i < labels.size(); i++) {
      if (family(labels.get(i)).equals(family(labels.get(index)))) {
        files.addAll(entry.codeOf(i));
      }
    }
    return List.copyOf(files);
  }

  private static String family(String label) {
    return CodeTabs.isLanguage(label) ? "" : label.split(" · ", 2)[0];
  }

  /** The order they are shown in: Java with annotations, YAML, Java with components, the rest. */
  static List<Integer> order(List<String> labels) {
    var order = new ArrayList<Integer>();
    for (int i = 0; i < labels.size(); i++) {
      order.add(i);
    }
    order.sort(java.util.Comparator.comparingInt(i -> CodeTabs.place(labels.get(i))));
    return order;
  }
}
