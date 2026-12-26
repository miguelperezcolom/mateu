package io.mateu.core.infra.declarative.orchestrators.importwizard;

import static io.mateu.uidl.reflection.GenericClassProvider.getGenericClass;

import io.mateu.core.infra.declarative.BuiltInTexts;
import io.mateu.core.infra.declarative.orchestrators.wizard.Wizard;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.WizardCompletionAction;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.TitleSupplier;
import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;

/**
 * Guided CSV import wizard: upload (or paste) a CSV, map its columns onto the row class's fields
 * (auto-mapped by name similarity, adjustable in an inline-editable grid), review a validation
 * report (conversion failures + jakarta constraint violations per line), then import the valid rows
 * through {@link #importRows(List, HttpRequest)}. The result step shows imported/skipped counts.
 *
 * <p>Extend it, route it with {@code @UI}, and implement {@code importRows}:
 *
 * <pre>{@code
 * @UI("/product-import")
 * public class ProductImport extends ImportWizard<Product> {
 *   @Override
 *   protected void importRows(List<Product> rows, HttpRequest httpRequest) {
 *     rows.forEach(repository::save);
 *   }
 * }
 * }</pre>
 *
 * <p>A field of the row class that the user may not see or change by their roles is no target for a
 * column: it is not offered, and has what the class gives a new object. An {@code importRows} that
 * updates records there are already has to keep what they have in those fields.
 *
 * <p>{@code rowClass()} defaults to the {@code Row} generic argument; override {@link #title()} for
 * a custom heading.
 */
public abstract class ImportWizard<Row> extends Wizard implements TitleSupplier {

  @Label("Upload")
  protected UploadStep upload = new UploadStep();

  @Label("Mapping")
  protected MappingStep mapping = new MappingStep();

  @Label("Validation")
  protected ValidationStep validation = new ValidationStep();

  @Label("Result")
  protected ImportResultStep result;

  /**
   * The request being dispatched, stashed so the no-arg completion action can hand it to {@link
   * #importRows(List, HttpRequest)}; transient (and cleared before the response state is built) so
   * it never reaches the component state.
   */
  private transient HttpRequest currentRequest;

  /** The class each CSV data row hydrates into; defaults to the {@code Row} generic argument. */
  @SuppressWarnings("unchecked")
  protected Class<Row> rowClass() {
    return getGenericClass(getClass(), ImportWizard.class, "Row");
  }

  /**
   * Receives the valid typed rows when the user confirms the import. A field the user may not write
   * has its class's default, not what an existing record has: to update one, keep the stored value.
   */
  protected abstract void importRows(List<Row> rows, HttpRequest httpRequest);

  @Override
  public String title() {
    return "Import " + rowClass().getSimpleName();
  }

  @Override
  public void onHydrated(HttpRequest httpRequest) {
    super.onHydrated(httpRequest);
    // self-healing: the mapping grid's select options derive from it on every render
    mapping.rowClassName = rowClass().getName();
    io.mateu.core.application.security.WireTypes.emitted(mapping.rowClassName);
  }

  @Override
  public Object handleAction(String actionId, HttpRequest httpRequest) {
    currentRequest = httpRequest;
    try {
      int before = currentStepNumber();
      if ("next".equals(actionId) || "doImport".equals(actionId)) {
        var refused = quoteLeftOpen(httpRequest);
        if (refused == null && before > 0) { // the upload step makes the mapping again
          refused = fieldTakenTwice(httpRequest);
        }
        if (refused != null) {
          return refused;
        }
      }
      var outcome = super.handleAction(actionId, httpRequest);
      if ("next".equals(actionId)) {
        if (before == 0 && currentStepNumber() == 1) {
          populateMappings();
        }
        if (before == 1 && currentStepNumber() == 2) {
          validateRows();
        }
      }
      return outcome;
    } finally {
      // cleared before the response state is serialized, so the stash never leaks into it
      currentRequest = null;
    }
  }

  /**
   * An error with the line of a quote that is never closed, or null: what follows is unreadable.
   */
  private Message quoteLeftOpen(HttpRequest httpRequest) {
    var line = CsvParser.read(upload.content()).openQuoteLine();
    return line == null
        ? null
        : Message.error(
            BuiltInTexts.translate(
                    "The quotes opened on line {0} are never closed. Check the file.", httpRequest)
                .replace("{0}", String.valueOf(line)));
  }

  /**
   * An error naming the columns that go to the same field, or null: only one of their values would
   * be kept, in every row.
   */
  private Message fieldTakenTwice(HttpRequest httpRequest) {
    var columns = new LinkedHashMap<String, List<String>>();
    for (var column : mapping.mappings == null ? List.<ColumnMapping>of() : mapping.mappings) {
      if (column.targetField != null && !column.targetField.isBlank()) {
        columns.computeIfAbsent(column.targetField, k -> new ArrayList<>()).add(column.csvColumn);
      }
    }
    return columns.entrySet().stream()
        .filter(field -> field.getValue().size() > 1)
        .findFirst()
        .map(
            field ->
                Message.error(
                    BuiltInTexts.translate(
                            "Several columns go to the field {0}: {1}. Choose one.", httpRequest)
                        .replace("{0}", field.getKey())
                        .replace("{1}", String.join(", ", field.getValue()))))
        .orElse(null);
  }

  @WizardCompletionAction
  @Label("Import")
  Object doImport() {
    var preview = buildPreview();
    importRows(preview.validRows(), currentRequest);
    result = new ImportResultStep();
    result.imported = preview.validRows().size();
    result.skipped = preview.invalidRowCount();
    return null;
  }

  /** Parses the CSV header + first data row and auto-maps columns by name similarity. */
  private void populateMappings() {
    mapping.rowClassName = rowClass().getName();
    io.mateu.core.application.security.WireTypes.emitted(mapping.rowClassName);
    mapping.mappings = new ArrayList<>();
    var records = CsvParser.parse(upload.content());
    if (records.isEmpty()) {
      return;
    }
    var header = records.get(0);
    var sample = records.size() > 1 ? records.get(1) : List.<String>of();
    var fields = autoMap(header, ImportRowAssembler.assignableFields(currentRequest, rowClass()));
    for (int i = 0; i < header.size(); i++) {
      var sampleValue = i < sample.size() ? sample.get(i) : "";
      mapping.mappings.add(new ColumnMapping(i, header.get(i), sampleValue, fields.get(i)));
    }
  }

  /**
   * The field each column goes to, blank = unmapped: the one of its name (case-insensitive) first;
   * then, among the fields that are left, one whose name contains the column's or the other way
   * round. A field takes one column: two that look equally like it are the user's to decide.
   */
  private static List<String> autoMap(List<String> header, List<Field> targets) {
    var fields = new ArrayList<String>(Collections.nCopies(header.size(), ""));
    var free = new ArrayList<>(targets.stream().map(Field::getName).toList());
    for (int i = 0; i < header.size(); i++) {
      var column = normalized(header.get(i));
      var same = free.stream().filter(name -> normalized(name).equals(column)).findFirst();
      if (same.isPresent()) {
        fields.set(i, same.get());
        free.remove(same.get());
      }
    }
    var alike = new LinkedHashMap<String, List<Integer>>();
    for (int i = 0; i < header.size(); i++) {
      var column = normalized(header.get(i));
      if (!fields.get(i).isEmpty() || column.isEmpty()) {
        continue;
      }
      int position = i;
      free.stream()
          .filter(name -> normalized(name).contains(column) || column.contains(normalized(name)))
          .findFirst()
          .ifPresent(name -> alike.computeIfAbsent(name, k -> new ArrayList<>()).add(position));
    }
    alike.forEach(
        (name, columns) -> {
          if (columns.size() == 1) {
            fields.set(columns.get(0), name);
          }
        });
    return fields;
  }

  private static String normalized(String name) {
    return name.trim().toLowerCase(Locale.ROOT);
  }

  /** Re-parses and validates every data row when entering the validation step. */
  private void validateRows() {
    var preview = buildPreview();
    validation.validRows = preview.validRows().size();
    validation.invalidRows = preview.invalidRowCount();
    validation.columnsLeftOut =
        ImportRowAssembler.leftOut(
            currentRequest, rowClass(), CsvParser.parse(upload.content()), mapping.mappings);
    validation.issues = new ArrayList<>(preview.issues());
  }

  private ImportRowAssembler.Preview<Row> buildPreview() {
    return ImportRowAssembler.assemble(
        currentRequest, rowClass(), CsvParser.read(upload.content()), mapping.mappings);
  }
}
