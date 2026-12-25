package io.mateu.core.infra.declarative.orchestrators.importwizard;

import io.mateu.uidl.annotations.Internal;
import java.util.ArrayList;
import java.util.List;

/**
 * Minimal RFC-4180-ish CSV parser for the {@link ImportWizard}: quoted fields may embed the
 * separator, doubled quotes ({@code ""}) and newlines; rows end at {@code \n}, {@code \r\n} or
 * {@code \r}. A quote opens a quoted field only at its start: inside a value ({@code 24"}) it is
 * part of it. Both {@code ,} and {@code ;} separate fields — the separator is detected by counting
 * the candidates (outside quotes) on the first line.
 */
@Internal
public final class CsvParser {

  /**
   * What a file says.
   *
   * @param rows the cells of each record, but for the fully-blank ones
   * @param lines the line of the file each of them starts on, from 1
   * @param openQuoteLine the line of a quote that is never closed (the rest of the file is in its
   *     cell), or null
   */
  record Csv(List<List<String>> rows, List<Integer> lines, Integer openQuoteLine) {}

  /** Parses the whole content into rows of cells; fully-blank lines are dropped. */
  public static List<List<String>> parse(String content) {
    return read(content).rows();
  }

  static Csv read(String content) {
    if (content == null || content.isBlank()) {
      return new Csv(List.of(), List.of(), null);
    }
    if (content.charAt(0) == '\uFEFF') {
      content = content.substring(1); // the byte order mark a spreadsheet writes
    }
    var lines = new ArrayList<Integer>();
    int line = 1;
    int rowLine = 1;
    int quoteLine = 1;
    char separator = detectSeparator(content);
    var rows = new ArrayList<List<String>>();
    var row = new ArrayList<String>();
    var cell = new StringBuilder();
    boolean inQuotes = false;
    int i = 0;
    int length = content.length();
    while (i < length) {
      char c = content.charAt(i);
      if (inQuotes) {
        if (c == '"') {
          if (i + 1 < length && content.charAt(i + 1) == '"') {
            cell.append('"');
            i += 2;
            continue;
          }
          inQuotes = false;
          i++;
          continue;
        }
        if (c == '\n' || (c == '\r' && (i + 1 >= length || content.charAt(i + 1) != '\n'))) {
          line++;
        }
        cell.append(c);
        i++;
        continue;
      }
      if (c == '"' && cell.toString().isBlank()) {
        inQuotes = true;
        quoteLine = line;
        i++;
        continue;
      }
      if (c == separator) {
        row.add(cell.toString());
        cell.setLength(0);
        i++;
        continue;
      }
      if (c == '\r' || c == '\n') {
        row.add(cell.toString());
        cell.setLength(0);
        add(row, rowLine, rows, lines);
        row = new ArrayList<>();
        rowLine = ++line;
        if (c == '\r' && i + 1 < length && content.charAt(i + 1) == '\n') {
          i++;
        }
        i++;
        continue;
      }
      cell.append(c);
      i++;
    }
    if (cell.length() > 0 || !row.isEmpty()) {
      row.add(cell.toString());
      add(row, rowLine, rows, lines);
    }
    return new Csv(rows, lines, inQuotes ? quoteLine : null);
  }

  private static void add(
      List<String> row, int line, List<List<String>> rows, List<Integer> lines) {
    if (!row.stream().allMatch(String::isBlank)) {
      rows.add(row);
      lines.add(line);
    }
  }

  /**
   * The field separator, detected on the first line: {@code ;} when it outnumbers {@code ,} outside
   * quotes, else {@code ,}.
   */
  static char detectSeparator(String content) {
    int commas = 0;
    int semicolons = 0;
    boolean inQuotes = false;
    boolean atStart = true;
    for (int i = 0; i < content.length(); i++) {
      char c = content.charAt(i);
      if (c == '"' && (inQuotes || atStart)) {
        inQuotes = !inQuotes;
        atStart = false;
      } else if (!inQuotes) {
        atStart = c == ',' || c == ';' || (atStart && Character.isWhitespace(c));
        if (c == '\r' || c == '\n') {
          break;
        }
        if (c == ',') {
          commas++;
        }
        if (c == ';') {
          semicolons++;
        }
      }
    }
    return semicolons > commas ? ';' : ',';
  }

  private CsvParser() {}
}
