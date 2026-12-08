package io.mateu.uidl.data;

import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.fluent.UserTrigger;
import java.util.List;
import java.util.Map;
import lombok.Builder;

/**
 * One field of a fluent form: an id (the key of the component state it is bound to), a label, a
 * {@link FieldDataType} and an optional {@link FieldStereotype} (how it is edited — select,
 * textarea, grid…), plus the usual modifiers (required, read-only, placeholder, options…). It is
 * what a reflected form field becomes, so anything an annotation can say about a field can be said
 * here. Build it with {@code FormField.builder()}.
 */
@Builder(toBuilder = true)
public record FormField(
    String id,
    String label,
    FieldDataType dataType,
    FieldStereotype stereotype,
    boolean readOnly,
    boolean required,
    boolean autofocus,
    String placeholder,
    String description,
    List<Option> options,
    RemoteCoordinates remoteCoordinates,
    RestDataSource optionsSource,
    Object initialValue,
    String style,
    String cssClasses,
    List<GridContent> columns,
    boolean inlineEditing,
    String onItemSelectionActionId,
    String rowSelectionShortcut,
    int colspan,
    FormPosition formPosition,
    String formStyle,
    String formTheme,
    int formColumns,
    int sliderMin,
    int sliderMax,
    boolean stepButtonsVisible,
    double step,
    Double min,
    Double max,
    String itemIdPath,
    Map<String, String> attributes,
    String detailPath,
    boolean useButtonForDetail,
    String minHeightWhenDetailVisible,
    int optionsColumns,
    boolean mainFilter,
    // tree selects (stereotype treeSelect): restrict selection to leaf nodes
    boolean treeLeavesOnly,
    boolean multiline,
    // property-list sections (@Section(propertyList=true)): render as a read-only row with the
    // label aligned left and the plain-text value aligned right, separated by a divider line
    boolean propertyRow,
    NavLink link,
    // the HTML autocomplete token of a field about the user (WCAG 1.3.5): "email", "given-name"…
    String autocomplete,
    // the field's own actions: buttons drawn with it (@FieldAction)
    List<FormFieldAction> fieldActions,
    // a DENSE header's cell (@Section(dense=true)): read-only, label above the plain-text value
    @io.mateu.uidl.annotations.Experimental("dense header (since 3.0.23)") boolean propertyCell,
    // a grid field's BULK BAR: the actions on its selected rows (@Button(forGrid=…)), drawn above
    // the grid while rows are selected; Button or ButtonGroup items
    @io.mateu.uidl.annotations.Experimental("bulk bar (since 3.0.23)")
        List<UserTrigger> bulkActions)
    implements Component {

  public FormField {
    stereotype = stereotype != null ? stereotype : FieldStereotype.regular;
  }

  /**
   * The canonical constructor before {@code autocomplete} was added (kept for binary
   * compatibility).
   */
  public FormField(
      String id,
      String label,
      FieldDataType dataType,
      FieldStereotype stereotype,
      boolean readOnly,
      boolean required,
      boolean autofocus,
      String placeholder,
      String description,
      List<Option> options,
      RemoteCoordinates remoteCoordinates,
      RestDataSource optionsSource,
      Object initialValue,
      String style,
      String cssClasses,
      List<GridContent> columns,
      boolean inlineEditing,
      String onItemSelectionActionId,
      String rowSelectionShortcut,
      int colspan,
      FormPosition formPosition,
      String formStyle,
      String formTheme,
      int formColumns,
      int sliderMin,
      int sliderMax,
      boolean stepButtonsVisible,
      double step,
      Double min,
      Double max,
      String itemIdPath,
      Map<String, String> attributes,
      String detailPath,
      boolean useButtonForDetail,
      String minHeightWhenDetailVisible,
      int optionsColumns,
      boolean mainFilter,
      boolean treeLeavesOnly,
      boolean multiline,
      boolean propertyRow,
      NavLink link) {
    this(
        id,
        label,
        dataType,
        stereotype,
        readOnly,
        required,
        autofocus,
        placeholder,
        description,
        options,
        remoteCoordinates,
        optionsSource,
        initialValue,
        style,
        cssClasses,
        columns,
        inlineEditing,
        onItemSelectionActionId,
        rowSelectionShortcut,
        colspan,
        formPosition,
        formStyle,
        formTheme,
        formColumns,
        sliderMin,
        sliderMax,
        stepButtonsVisible,
        step,
        min,
        max,
        itemIdPath,
        attributes,
        detailPath,
        useButtonForDetail,
        minHeightWhenDetailVisible,
        optionsColumns,
        mainFilter,
        treeLeavesOnly,
        multiline,
        propertyRow,
        link,
        null,
        null);
  }

  /**
   * The canonical constructor before {@code fieldActions} was added (kept for binary
   * compatibility).
   */
  public FormField(
      String id,
      String label,
      FieldDataType dataType,
      FieldStereotype stereotype,
      boolean readOnly,
      boolean required,
      boolean autofocus,
      String placeholder,
      String description,
      List<Option> options,
      RemoteCoordinates remoteCoordinates,
      RestDataSource optionsSource,
      Object initialValue,
      String style,
      String cssClasses,
      List<GridContent> columns,
      boolean inlineEditing,
      String onItemSelectionActionId,
      String rowSelectionShortcut,
      int colspan,
      FormPosition formPosition,
      String formStyle,
      String formTheme,
      int formColumns,
      int sliderMin,
      int sliderMax,
      boolean stepButtonsVisible,
      double step,
      Double min,
      Double max,
      String itemIdPath,
      Map<String, String> attributes,
      String detailPath,
      boolean useButtonForDetail,
      String minHeightWhenDetailVisible,
      int optionsColumns,
      boolean mainFilter,
      boolean treeLeavesOnly,
      boolean multiline,
      boolean propertyRow,
      NavLink link,
      String autocomplete) {
    this(
        id,
        label,
        dataType,
        stereotype,
        readOnly,
        required,
        autofocus,
        placeholder,
        description,
        options,
        remoteCoordinates,
        optionsSource,
        initialValue,
        style,
        cssClasses,
        columns,
        inlineEditing,
        onItemSelectionActionId,
        rowSelectionShortcut,
        colspan,
        formPosition,
        formStyle,
        formTheme,
        formColumns,
        sliderMin,
        sliderMax,
        stepButtonsVisible,
        step,
        min,
        max,
        itemIdPath,
        attributes,
        detailPath,
        useButtonForDetail,
        minHeightWhenDetailVisible,
        optionsColumns,
        mainFilter,
        treeLeavesOnly,
        multiline,
        propertyRow,
        link,
        autocomplete,
        null,
        false,
        null);
  }

  /**
   * The canonical constructor before {@code propertyCell} and {@code bulkActions} were added (kept
   * for binary compatibility).
   */
  public FormField(
      String id,
      String label,
      FieldDataType dataType,
      FieldStereotype stereotype,
      boolean readOnly,
      boolean required,
      boolean autofocus,
      String placeholder,
      String description,
      List<Option> options,
      RemoteCoordinates remoteCoordinates,
      RestDataSource optionsSource,
      Object initialValue,
      String style,
      String cssClasses,
      List<GridContent> columns,
      boolean inlineEditing,
      String onItemSelectionActionId,
      String rowSelectionShortcut,
      int colspan,
      FormPosition formPosition,
      String formStyle,
      String formTheme,
      int formColumns,
      int sliderMin,
      int sliderMax,
      boolean stepButtonsVisible,
      double step,
      Double min,
      Double max,
      String itemIdPath,
      Map<String, String> attributes,
      String detailPath,
      boolean useButtonForDetail,
      String minHeightWhenDetailVisible,
      int optionsColumns,
      boolean mainFilter,
      boolean treeLeavesOnly,
      boolean multiline,
      boolean propertyRow,
      NavLink link,
      String autocomplete,
      List<FormFieldAction> fieldActions) {
    this(
        id,
        label,
        dataType,
        stereotype,
        readOnly,
        required,
        autofocus,
        placeholder,
        description,
        options,
        remoteCoordinates,
        optionsSource,
        initialValue,
        style,
        cssClasses,
        columns,
        inlineEditing,
        onItemSelectionActionId,
        rowSelectionShortcut,
        colspan,
        formPosition,
        formStyle,
        formTheme,
        formColumns,
        sliderMin,
        sliderMax,
        stepButtonsVisible,
        step,
        min,
        max,
        itemIdPath,
        attributes,
        detailPath,
        useButtonForDetail,
        minHeightWhenDetailVisible,
        optionsColumns,
        mainFilter,
        treeLeavesOnly,
        multiline,
        propertyRow,
        link,
        autocomplete,
        fieldActions,
        false,
        null);
  }

  @Override
  // A YAML-authored field declares only what it needs, so these two arrive null on a `filters:`
  // entry that says nothing about them — and every mapper reads them by `.name()`. GridColumn
  // already defends the same two; FormField did not, so a filter without a `dataType` answered the
  // whole screen with a NullPointerException.
  public FieldDataType dataType() {
    return dataType != null ? dataType : FieldDataType.string;
  }

  public FieldStereotype stereotype() {
    return stereotype != null ? stereotype : FieldStereotype.regular;
  }

  public List<Option> options() {
    return options != null ? options : List.of();
  }

  public List<GridContent> columns() {
    return columns != null ? columns : List.of();
  }
}
