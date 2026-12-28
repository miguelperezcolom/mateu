package io.mateu.explorer;

import io.mateu.explorer.catalog.Entry.CodeFile;
import io.mateu.explorer.catalog.ExplorerCatalog;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * The Code tabs of an entry, in the order somebody compares them: the same screen in every language
 * (Java with annotations first), then Java built with components, then YAML, then any other file.
 */
final class CodeTabs {

  private static final List<String> ORDER =
      List.of("Java · annotations", "C#", "TypeScript", "Python", "Rust", "Java · components", "YAML");

  private CodeTabs() {}

  /** Every file with the label of its tab. Files that share a label also say their name. */
  static Map<CodeFile, String> of(List<CodeFile> files) {
    var kinds = new LinkedHashMap<CodeFile, String>();
    files.stream()
        .sorted(Comparator.comparingInt(f -> place(kind(f))))
        .forEach(f -> kinds.put(f, kind(f)));
    var times = kinds.values().stream().collect(Collectors.groupingBy(k -> k, Collectors.counting()));
    kinds.replaceAll((file, kind) -> times.get(kind) > 1 ? kind + " · " + name(file) : kind);
    return kinds;
  }

  static int place(String kind) {
    var i = ORDER.indexOf(kind);
    return i < 0 ? ORDER.size() : i;
  }

  /** What a file is, in the words of its tab. */
  static String kind(CodeFile file) {
    if (file.label() != null) {
      return file.label();
    }
    return switch (file.language()) {
      case "java" -> buildsComponents(file) ? "Java · components" : "Java · annotations";
      case "yaml" -> "YAML";
      default -> name(file);
    };
  }

  private static boolean buildsComponents(CodeFile file) {
    var text = ExplorerCatalog.source(file.path()).orElse("");
    return text.contains("ComponentTreeSupplier") || text.contains(".builder()");
  }

  private static String name(CodeFile file) {
    return file.path().substring(file.path().lastIndexOf('/') + 1);
  }
}
