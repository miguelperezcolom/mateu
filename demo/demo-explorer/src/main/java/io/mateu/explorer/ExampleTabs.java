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

  /** The order they are shown in: Java with annotations, Java with components, YAML, the rest. */
  static List<Integer> order(List<String> labels) {
    var order = new ArrayList<Integer>();
    for (int i = 0; i < labels.size(); i++) {
      order.add(i);
    }
    order.sort(java.util.Comparator.comparingInt(i -> CodeTabs.place(labels.get(i))));
    return order;
  }
}
