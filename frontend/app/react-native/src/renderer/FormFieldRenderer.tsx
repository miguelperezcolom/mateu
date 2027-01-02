import { FilesField } from './FilesField';
import React, { useEffect, useState } from 'react';
import { inputPurposeProps } from '../a11y/inputPurpose';
import { FieldFocusRegistrar } from '../ui/fieldFocus';
import { Modal, View, StyleSheet, ScrollView } from 'react-native';
import { MIcon } from '../ui/controls';
import { TouchableOpacity } from '../ui/Touchable';
import { HelperText, SegmentedButtons, Switch as PaperSwitch, Text as PaperText } from 'react-native-paper';
import { DenseFields, MateuButton, OutlinedDecimalInput, OutlinedInput, OutlinedTrigger, StatusChip } from '../ui/controls';
import { optionLabelOf, readOnlyFieldText, readOnlyStatus } from '../core/readOnlyDisplay';
import { withoutRow, withRow } from '../core/formRows';
import { Text, TextInput } from '../ui/Text';
import { PhotoCaptureField, SignatureField } from './CaptureFields';
import { MultilingualField } from './MultilingualField';
import { DateField, TimeField } from './DateField';
import {
  BadgeChip,
  ColorField,
  formatMoney,
  ImagePreview,
  LinkText,
  MultiSelectField, TypedValueInput,
  CheckboxGroupField,
  FileUploadField,
  ListBoxField,
  RadioField,
  RichText,
  SliderField,
  StarsField,
  StepperField,
  DecimalInput,
  UploadableImageField,
} from './FieldWidgets';
import { LookupField } from './LookupField';
import { rowChangesOf } from '../core/fixedRows';
import { typedPick, withTypedOptions } from '../core/customValues';
import { gridColumnBox } from './wireWidgets';

type RowChanges = ReturnType<typeof rowChangesOf>;
import { showsAsReadOnlyText } from './readOnlyText';
import { lookupLabelOf, readOnlyLookupText } from '../core/readOnlyDisplay';
import { interpolate, interpolateUrl } from '../core/expressions';
import { fetchExternalJson, mapItemsToOptions, restSourceCallOf, type FetchedOption } from '../core/restFetch';
import { isMultiValued, pickedStrings, pickedValue, pickedValues, widgetOptionsOf } from '../core/fieldOptions';
import { useViewController } from './MateuViewHost';
import { theme, themed } from '../theme';
import { fieldA11y, buttonA11y, modalA11y, headingA11y, announce } from '../a11y/a11y';
import { fieldPlaceholder, fieldStereotype } from '../core/uxRules';
import { moneyInputCommit, typedNumber, moneyInputText, stepperValue } from '../core/uxRules';
import { flattenColumnGroups } from './columnGroups';
import { CellValue } from './ListingCell';
import { columnDefsOf, type ColDef } from './crudListing';
import { buildAggregateFooters, totalsOfRows } from '../core/listingGroups';
import { uploadConfigOf } from '../core/fileUploads.ts';
import { fieldActionAccessibleName, fieldActionLabel, fieldActionRun, fieldActionsOf, type FieldAction } from '../core/fieldActions.ts';
import { materialIconOf } from '../ui/wireIcons';
import { bulkActionsOf, bulkBarWords, gridSelects, keptSelection, selectAllState, selectionKeyOf, toggledAll, toggledRow } from '../core/bulkBar';
import { actionScopeOf } from '../core/actionMenus';
import { BulkBar } from './BulkBar';
import { uiLocale } from '../core/money';

interface Option {
  children?: Option[];
  label: string;
  value: string;
}

interface GridColumnMeta extends Partial<Pick<ColDef, 'tones' | 'valueLabels' | 'icons' | 'toneWhen' | 'stereotype' | 'aggregate'>> {
  id: string;
  label?: string;
  dataType?: string;
  /** Where the column's values line up (`end` for numbers and money). */
  align?: string | null;
  editorType?: string | null;
  editorOptions?: Option[] | null;
  width?: string | null;
  flexGrow?: string | number | null;
}

interface FieldMeta {
  fieldId: string;
  label?: string;
  /** A placeholder the developer declared (FormFieldDto.placeholder) — the only one shown. */
  placeholder?: string | null;
  /** The input's purpose, an HTML autocomplete token (FormFieldDto.autocomplete; WCAG 1.3.5). */
  autocomplete?: string | null;
  /** @Help — read after the field name as guidance (accessibilityHint). */
  description?: string;
  dataType?: string;
  stereotype?: string;
  /** @AllowCustomValue: a combobox / multiSelect takes what is typed. */
  allowCustomValue?: boolean;
  required?: boolean;
  readOnly?: boolean;
  disabled?: boolean;
  initialValue?: unknown;
  options?: Option[];
  /** @RestOptions: options fetched CLIENT-SIDE from an arbitrary REST endpoint (url/method/headers/
   *  body interpolated; itemsPath→array; valuePath/labelPath per item). */
  optionsSource?: {
    url: string;
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    itemsPath?: string;
    valuePath?: string;
    labelPath?: string;
    /** Fetch through the Mateu server (no CORS, secrets server-side) instead of directly. */
    proxy?: boolean;
  };
  /** Grid fields: ClientSide GridColumn nodes. */
  columns?: { metadata?: GridColumnMeta }[];
  /** Lookup fields: remote search coordinates (action = `search-<fieldId>` by convention). */
  remoteCoordinates?: { action?: string | null } | null;
  sliderMin?: number;
  sliderMax?: number;
  step?: number;
  stepButtonsVisible?: boolean;
  multiline?: boolean;
  /** Property-list sections (@Section(propertyList=true)): read-only row, label left / value
   *  right, divider between rows. */
  propertyRow?: boolean;
  propertyCell?: boolean;
  bulkActions?: Record<string, unknown>[];
  /** @OnRowSelected on grid fields: routed action id run with parameters._clickedRow. */
  onItemSelectionActionId?: string | null;
  /** @FieldAction: the field's own buttons, drawn after its input (FormFieldDto.fieldActions). */
  fieldActions?: FieldAction[] | null;
}

interface Props {
  metadata: FieldMeta;
  state: Record<string, unknown>;
  onStateChange: (fieldId: string, value: unknown) => void;
  /** Client-side validation error to surface under the input. */
  error?: string;
}

/** A form field; its input can be asked for the focus (the first invalid field of a rejected save). */
export function FormFieldRenderer(props: Props) {
  const controller = useViewController();
  const fieldId = props.metadata.fieldId;
  const register = React.useCallback((focus: () => void, isFocused?: () => boolean) => controller.registerFieldFocus(fieldId, focus, isFocused), [controller, fieldId]);
  return (
    <FieldFocusRegistrar.Provider value={register}>
      <FormFieldBody {...props} />
    </FieldFocusRegistrar.Provider>
  );
}

function FormFieldBody({ metadata, state, onStateChange, error }: Props) {
  const { fieldId, dataType = 'string', readOnly = false, disabled = false, options: declaredOptions = [] } = metadata;
  // @Multiline: a multiline field naming no other widget is a textarea (uxRules.fieldStereotype)
  const stereotype = fieldStereotype(metadata);
  const controller = useViewController();
  // @RestOptions: the options a REST source gives, fetched on the device — for EVERY options widget
  // (a select, a radio group, a list box, a multi-select…), the multi-value ones included
  const sourced = useSourcedOptions(metadata.optionsSource, fieldId, state, controller.session.appState);
  const options: Option[] = sourced ? widgetOptionsOf(sourced) : declaredOptions;
  // a pick written back as the options' own values (a source's ids are numbers)
  const commitPicked = (picked: string[]) => commit(fieldId, sourced ? pickedValues(sourced, picked) : picked);
  const commitOne = (picked: string) => commit(fieldId, sourced ? pickedValue(sourced, picked) : picked);

  // widgets that derive their display from props (switch, date, selects, grid) keep a local echo of
  // the last committed value; an edit re-publishes the same state, and a value the SERVER changes
  // arrives with a remount (or replaces the echo below when it differs).
  const [localValue, setLocalValue] = useState<unknown>(undefined);
  // what the server changes while the field stays mounted (a part of a stream) replaces the echo
  const [seenValue, setSeenValue] = useState<unknown>(state[fieldId]);
  if (state[fieldId] !== seenValue) {
    setSeenValue(state[fieldId]);
    setLocalValue(undefined);
  }
  // the language a multilingual field shows (its @FieldAction buttons are told it)
  const multilingualLanguage = React.useRef<string | undefined>(undefined);
  const rawValue = (localValue !== undefined ? localValue : state[fieldId] ?? metadata.initialValue) ?? '';
  const stringValue = rawValue === null || rawValue === undefined ? '' : String(rawValue);
  const commit = (id: string, v: unknown) => {
    setLocalValue(v);
    onStateChange(id, v);
  };

  // Rule-driven attribute overrides (SetAttributeValue: hidden/disabled/required) + interpolation
  const ruleAttrs = controller.fieldAttributes[fieldId] ?? {};
  const label = interpolate(metadata.label ?? '', { state, appState: controller.session.appState });
  const required = ruleAttrs['required'] !== undefined ? Boolean(ruleAttrs['required']) : metadata.required === true;
  const dense = React.useContext(DenseFields);
  if (ruleAttrs['hidden']) return null;

  const editable = !readOnly && !disabled && !ruleAttrs['disabled'];
  // @FieldAction buttons: shown on a read-only field too (copy, look up…), off on a disabled one
  const fieldActions = fieldActionsOf(metadata);
  const fieldDisabled = disabled || Boolean(ruleAttrs['disabled']);
  // RN-10: only a declared placeholder — the label echoed inside the box made empty fields look filled.
  const placeholder = fieldPlaceholder(metadata);
  const help = (metadata.description ?? '').trim();

  // A TextInput cannot be associated with the <Text> label above it — React Native has no
  // labelFor and no aria-labelledby — so the name has to be handed to the control itself, or the
  // field is announced as a bare "text field". Computed once and spread onto whichever branch
  // below actually renders.
  const a11y = fieldA11y({
    label: label || fieldId,
    description: metadata.description,
    required,
    editable,
    error,
  });

  // Property-list row (@Section(propertyList=true)): read-only, label left / plain-text value
  // right, divider under the row — same contract as the web renderers' FormField.propertyRow.
  // Dense header cell (design/backoffice-components.md §4): read-only, the label ABOVE the value,
  // muted; the form lays them out two a row on a phone, four on a tablet (FormLayout/propertyCells).
  if (metadata.propertyCell) {
    const isBool = dataType === 'bool' || dataType === 'boolean' || rawValue === true || rawValue === false;
    const status = dataType === 'status' ? readOnlyStatus(metadata, rawValue) : null;
    const text = isBool
      ? (rawValue === true || rawValue === 'true' ? '✓' : '—')
      : readOnlyFieldText(metadata, rawValue) || '—';
    const shown = !!label && label !== 'null';
    return (
      <View style={styles.propertyCell} accessible accessibilityLabel={`${shown ? label + ', ' : ''}${status ? status.label : text}`}>
        {shown && <Text style={styles.propertyCellLabel}>{label}</Text>}
        {status ? <StatusChip label={status.label} tone={status.tone} /> : <Text style={styles.propertyCellValue}>{text}</Text>}
      </View>
    );
  }

  if (metadata.propertyRow) {
    const isBool = dataType === 'bool' || dataType === 'boolean' || rawValue === true || rawValue === false;
    // money formatted, an option's label instead of its code, a status as its tone chip
    const status = dataType === 'status' ? readOnlyStatus(metadata, rawValue) : null;
    const text = isBool
      ? (rawValue === true || rawValue === 'true' ? '✓' : '—')
      : readOnlyFieldText(metadata, rawValue) || '—';
    return (
      <View style={styles.propertyRow}>
        {!!label && label !== 'null' && <Text style={styles.propertyRowLabel}>{label}</Text>}
        {status ? <StatusChip label={status.label} tone={status.tone} /> : <Text style={styles.propertyRowValue}>{text}</Text>}
      </View>
    );
  }

  // Text-like inputs, selects and dates draw their label INSIDE the outline (Material outlined
  // field) and their error under it; everything else keeps the label above.
  let ownLabel = false;
  // WCAG 1.3.5: the field's autocomplete token as the platform's autofill hints (every text box)
  const outlined = { label: label || fieldId, required, error, a11y, ...(editable ? inputPurposeProps(metadata.autocomplete) : {}) } as const;
  const renderInput = () => {
    // A text per language (@Multilingual): its own widget, editable or read-only
    if (stereotype === 'multilingual') {
      return (
        <MultilingualField
          fieldId={fieldId}
          label={label}
          value={rawValue}
          attributes={(metadata as { attributes?: unknown }).attributes}
          editable={editable}
          required={required}
          error={error}
          controller={controller}
          onChange={(texts) => commit(fieldId, texts)}
          onLanguage={(language) => { multilingualLanguage.current = language; }}
        />
      );
    }
    // Grid: an array-of-rows field (nested collection). Read-only shows the table; editable
    // opens a row form on tap (mobile-friendly counterpart of the web's inline editors).
    if (stereotype === 'grid' || (dataType === 'array' && (metadata.columns?.length ?? 0) > 0)) {
      // with bulk actions (§4): rows are selected (a checkbox, or a long press) and the bar acts on them
      const rowChanges = rowChangesOf(metadata as unknown as Record<string, unknown>);
      if (gridSelects(metadata)) {
        return (
          <GridWithBulkBar
            rowChanges={rowChanges}
            readOnly={readOnly}
            fieldId={fieldId}
            buttons={bulkActionsOf(metadata)}
            state={state}
            columns={flattenColumnGroups(metadata.columns ?? []).map((c) => c.metadata).filter(Boolean) as GridColumnMeta[]}
            rows={Array.isArray(rawValue) ? (rawValue as Record<string, unknown>[]) : []}
            editable={editable}
            onChange={(rows) => commit(fieldId, rows)}
          />
        );
      }
      return (
        <GridField
          rowChanges={rowChanges}
          readOnly={readOnly}
          columns={flattenColumnGroups(metadata.columns ?? []).map((c) => c.metadata).filter(Boolean) as GridColumnMeta[]}
          rows={Array.isArray(rawValue) ? (rawValue as Record<string, unknown>[]) : []}
          editable={editable}
          onChange={(rows) => commit(fieldId, rows)}
          onRowSelected={
            metadata.onItemSelectionActionId && !(editable && metadata.onItemSelectionActionId === `${fieldId}_selected`)
              ? (row) => void controller.runAction(metadata.onItemSelectionActionId!, { _clickedRow: row })
              : undefined
          }
        />
      );
    }

    // A status (dataType status): its tone chip — a plain word ("AVAILABLE") reads as its option
    // label or as words, toned by its meaning (the web's toStatus); a Mateu {type, message} as is
    if (dataType === 'status') {
      const status = readOnlyStatus(metadata, rawValue);
      return status ? <StatusChip label={status.label} tone={status.tone} /> : <ReadOnlyValue label={label || fieldId} text="" />;
    }

    // Boolean badge chip (@Badge): lit when true, shows the label
    if (stereotype === 'badge') {
      return <BadgeChip label={label || fieldId} on={Boolean(rawValue)} />;
    }

    // Boolean (also the toggle/checkbox stereotypes)
    if (dataType === 'bool' || dataType === 'boolean' || dataType === 'Boolean') {
      ownLabel = true;
      return (
        // a Material switch row: the label on the left, the switch on the right
        <View style={styles.switchRow}>
          <PaperText variant="bodyLarge" style={styles.switchLabel} importantForAccessibility="no" accessibilityElementsHidden>
            {label || fieldId}{required ? ' *' : ''}
          </PaperText>
          {/* RN-07: the switch carries the field's name (it was announced as an unnamed "switch"). */}
          <PaperSwitch
            {...a11y}
            accessibilityRole="switch"
            value={Boolean(rawValue)}
            onValueChange={(v) => commit(fieldId, v)}
            disabled={!editable}
            color={theme.primary}
          />
        </View>
      );
    }

    // Plain bulleted list (@BulletedList on a collection field): read-only <ul>
    if (stereotype === 'bulletedList') {
      const items = Array.isArray(rawValue) ? rawValue.map(String) : stringValue ? [stringValue] : [];
      return (
        <View style={styles.bulletedField}>
          {items.map((item, i) => (
            <View key={i} style={styles.bulletedFieldRow}>
              <Text style={styles.bulletedFieldDot}>•</Text>
              <Text style={styles.bulletedFieldText}>{item}</Text>
            </View>
          ))}
        </View>
      );
    }

    // Plain read-only text (@PlainText context): money formats, @Multiline wraps
    if (stereotype === 'plainText') {
      const text = readOnlyFieldText(metadata, rawValue);
      return (
        <Text style={styles.plainText} numberOfLines={metadata.multiline ? undefined : 1}>
          {text}
        </Text>
      );
    }

    // Radio buttons (small enums / @UseRadioButtons)
    if (stereotype === 'radio' && options.length > 0) {
      return <RadioField options={options} value={stringValue} editable={editable} onChange={commitOne} />;
    }

    // Multi-value fields — the value is a list: a multiSelect, and a list box / combobox on a
    // collection (chips on a phone; a list box keeps its always-open list)
    if (isMultiValued(dataType, stereotype, rawValue) && !(stereotype === 'combobox' && metadata.remoteCoordinates) && (stereotype !== 'checkbox' || options.length > 0)) {
      const selected = pickedStrings(rawValue);
      // @Stereotype(checkbox) on a collection: a checkbox group (a list of values, like multiSelect)
      if (stereotype === 'checkbox') return <CheckboxGroupField options={options} value={selected} editable={editable} onChange={commitPicked} />;
      if (stereotype === 'listBox') return <ListBoxField options={options} value={selected} multiple editable={editable} onChange={commitPicked} />;
      return <MultiSelectField options={options} value={selected} editable={editable} onChange={commitPicked} allowCustom={metadata.allowCustomValue === true} label={label || fieldId} />;
    }

    // @Stereotype(listBox): the options always visible, one chosen
    if (stereotype === 'listBox' && options.length > 0) {
      return <ListBoxField options={options} value={stringValue} editable={editable} onChange={commitOne} />;
    }

    // @FileUpload: uploaded through the app's storage port when the server issued a ticket, else a
    // data URI (design/uploads/file-uploads-contract.md)
    if (stereotype === 'fileUpload') {
      const config = uploadConfigOf((metadata as { attributes?: unknown }).attributes);
      return <FileUploadField value={rawValue} config={config} editable={editable} api={controller.session.api} onChange={(v) => commit(fieldId, v)} />;
    }

    // a `file` field (List<File>): every file goes to /upload as multipart/form-data
    if (dataType === 'file') {
      return <FilesField value={rawValue} editable={editable} api={controller.session.api} onChange={(v) => commit(fieldId, v)} />;
    }

    // Stars rating
    if (stereotype === 'stars') {
      return <StarsField value={Number(rawValue) || 0} editable={editable} onChange={(v) => commit(fieldId, v)} />;
    }

    // Slider
    if (stereotype === 'slider') {
      return (
        <SliderField
          {...a11y}
          min={metadata.sliderMin ?? 0}
          max={metadata.sliderMax ?? 100}
          step={metadata.step ?? 1}
          value={Number(rawValue) || 0}
          editable={editable}
          onChange={(v) => commit(fieldId, v)}
        />
      );
    }

    // Color picker
    if (stereotype === 'color') {
      return <ColorField value={stringValue} editable={editable} onChange={(v) => commit(fieldId, v)} />;
    }

    // Images: read-only preview / @UploadableImage picker (data URI round-trip)
    if (stereotype === 'uploadableImage') {
      return <UploadableImageField value={stringValue} editable={editable} onChange={(v) => commit(fieldId, v)} />;
    }
    if (stereotype === 'image') {
      return <ImagePreview value={stringValue} />;
    }

    // Link (read-only navigations)
    if (stereotype === 'link' && !editable) {
      return <LinkText value={stringValue} />;
    }

    // Rich content: rendered read-only, textarea when editable
    if (['markdown', 'html', 'richText'].includes(stereotype)) {
      const content = stringValue;
      if (!editable) return <RichText value={content} kind={stereotype as 'markdown' | 'html' | 'richText'} />;
      ownLabel = true;
      // the web's source + Preview editor (mateu-markup-editor): the source in an outlined box,
      // and a Preview that draws it — the markdown rendered, the HTML/rich text as its text
      return (
        <MarkupEditor
          kind={stereotype as 'markdown' | 'html' | 'richText'}
          value={content}
          onChange={(v) => commit(fieldId, v)}
          input={(
            <OutlinedInput
              {...outlined}
              style={styles.textarea}
              value={content}
              onChangeText={(v) => commit(fieldId, v)}
              multiline
              numberOfLines={6}
              placeholder={placeholder}
            />
          )}
        />
      );
    }

    // Date / datetime: calendar picker committing the ISO wire format
    // (dateTime: LocalDateTime as the Java server spells it — it used to fall through to a text box)
    if (dataType === 'date' || dataType === 'datetime' || dataType === 'dateTime') {
      if (!editable) return <ReadOnlyValue label={label || fieldId} text={stringValue.replace('T', ' ')} />;
      ownLabel = true;
      return (
        <DateField
          {...a11y}
          label={label || fieldId}
          required={required}
          error={error}
          value={stringValue}
          editable={editable}
          withTime={dataType === 'datetime' || dataType === 'dateTime'}
          placeholder={placeholder}
          onChange={(v) => commit(fieldId, v)}
        />
      );
    }

    // Lookup / searchable selects: remote search through the `search-<fieldId>` action
    if (stereotype === 'searchable' || (stereotype === 'combobox' && metadata.remoteCoordinates)) {
      // read-only (a record's view): plain text like every other read-only value — the label the
      // server sent in the data, not a box with the field's name in it
      if (!editable) return <ReadOnlyValue label={label || fieldId} text={readOnlyLookupText(controller.rendered.data, state, fieldId)} />;
      return (
        <LookupField
          {...a11y}
          fieldId={fieldId}
          label={label}
          value={stringValue}
          editable={editable}
          action={metadata.remoteCoordinates?.action}
          allowCustom={metadata.allowCustomValue === true}
          valueLabel={lookupLabelOf(controller.rendered.data, state, fieldId)}
          onChange={(v) => commit(fieldId, v)}
        />
      );
    }

    // Tree select: the dropdown unfolds a TREE (options carry children)
    if (stereotype === 'treeSelect') {
      ownLabel = true;
      return (
        <TreeSelectField
          label={label || fieldId}
          options={options}
          leavesOnly={(metadata as { treeLeavesOnly?: boolean }).treeLeavesOnly === true}
          value={stringValue}
          editable={editable}
          onChange={(v) => commit(fieldId, v)}
        />
      );
    }

    // Capture fields: signature pad (svg strokes rasterized by view-shot) and expo-camera —
    // both commit a data URI, the same wire contract as the web renderers
    if (stereotype === 'signature') {
      return <SignatureField value={stringValue} editable={editable} onChange={(v) => commit(fieldId, v)} />;
    }
    if (stereotype === 'camera') {
      return <PhotoCaptureField value={stringValue} editable={editable} onChange={(v) => commit(fieldId, v)} />;
    }

    // @RestOptions: a select over the source's options (fetched above), even while they load
    if (metadata.optionsSource) {
      ownLabel = true;
      return <OptionsField label={label || fieldId} required={required} error={error} options={options} value={stringValue} editable={editable} onChange={commitOne} allowCustom={metadata.allowCustomValue === true} />;
    }

    // Options (enum / static list)
    if (options.length > 0 || metadata.allowCustomValue) {
      if (!editable) return <ReadOnlyValue label={label || fieldId} text={optionLabelOf(metadata, rawValue) ?? stringValue} />;
      ownLabel = true;
      return <OptionsField label={label || fieldId} required={required} error={error} options={options} value={stringValue} editable={editable} onChange={(v) => commit(fieldId, v)} allowCustom={metadata.allowCustomValue === true} />;
    }

    // RN-08: a read-only value is TEXT, not an input box. A disabled TextInput looked exactly like
    // an editable one (same border, same background), so a view page read as a form the user could
    // not type into — and an empty value was an empty box. Now: the value as text, "—" when empty.
    if (showsAsReadOnlyText(editable, dataType, stereotype)) {
      const shown = stereotype === 'password' && stringValue ? '••••••••' : readOnlyFieldText(metadata, rawValue);
      return <ReadOnlyValue label={label || fieldId} text={shown} multiline={stereotype === 'textarea'} />;
    }

    // Textarea
    if (stereotype === 'textarea') {
      ownLabel = true;
      return (
        <OutlinedInput
          {...outlined}
          style={styles.textarea}
          value={stringValue}
          onChangeText={(v) => commit(fieldId, v)}
          multiline
          numberOfLines={4}
          editable={editable}
          placeholder={placeholder}
        />
      );
    }

    // Password
    if (stereotype === 'password') {
      ownLabel = true;
      return (
        <OutlinedInput
          {...outlined}
          value={stringValue}
          onChangeText={(v) => commit(fieldId, v)}
          secureTextEntry
          editable={editable}
          placeholder={placeholder}
        />
      );
    }

    // Time (LocalTime): an hour / minute picker committing HH:MM
    if (dataType === 'time') {
      ownLabel = true;
      return (
        <TimeField
          label={label || fieldId}
          required={required}
          error={error}
          value={stringValue}
          editable={editable}
          placeholder={placeholder}
          onChange={(v) => commit(fieldId, v)}
        />
      );
    }

    // Integer / long — step buttons when the wire asks for them
    if (['integer', 'int', 'long', 'Integer', 'Long'].includes(dataType)) {
      if (metadata.stepButtonsVisible) {
        return (
          <StepperField
            value={stepperValue(rawValue)}
            step={metadata.step ?? 1}
            editable={editable}
            onChange={(v) => commit(fieldId, v)}
          />
        );
      }
      ownLabel = true;
      return (
        <OutlinedDecimalInput
          {...outlined}
          text={stringValue}
          onChangeText={(v) => commit(fieldId, typedNumber(v, true))}
          keyboardType="number-pad"
          editable={editable}
          placeholder={placeholder}
        />
      );
    }

    // Decimal / money (money formats when read-only)
    if (['number', 'double', 'float', 'decimal', 'BigDecimal', 'money'].includes(dataType) || ['money', 'currency'].includes(stereotype)) {
      if (!editable && (dataType === 'money' || ['money', 'currency'].includes(stereotype))) {
        return <Text style={styles.plainText}>{formatMoney(rawValue)}</Text>;
      }
      const money = dataType === 'money' || ['money', 'currency'].includes(stereotype);
      ownLabel = true;
      return (
        <OutlinedDecimalInput
          {...outlined}
          text={money ? moneyInputText(rawValue) : stringValue}
          blurredText={money && stringValue !== "" ? formatMoney(rawValue) : undefined}
          onChangeText={(v) => commit(fieldId, money ? moneyInputCommit(rawValue, v) : typedNumber(v))}
          keyboardType="decimal-pad"
          editable={editable}
          placeholder={placeholder}
        />
      );
    }

    // Default text (email keyboard for the email stereotype)
    ownLabel = true;
    return (
      <OutlinedInput
        {...outlined}
        value={stringValue}
        onChangeText={(v) => commit(fieldId, v)}
        editable={editable}
        placeholder={placeholder}
        keyboardType={stereotype === 'email' ? 'email-address' : 'default'}
        autoCapitalize="none"
      />
    );
  };

  return (
    <View style={[styles.container, dense && styles.containerDense]}>
      {(() => {
        const input = renderInput();
        return (
          <>
            {!ownLabel && <PaperText variant="labelLarge" style={styles.label}>{label ?? fieldId}{required ? ' *' : ''}</PaperText>}
            {input}
            {!!error && !ownLabel && <HelperText type="error" visible style={styles.fieldError}>{error}</HelperText>}
            {/* @Help / description: the guidance under the field, visible (it lived only in the
                accessibility hint); an error under the field takes its place */}
            {!!help && !error && (
              <HelperText type="info" visible style={styles.fieldHelp} importantForAccessibility="no" accessibilityElementsHidden>{help}</HelperText>
            )}
            {fieldActions.length > 0 && (
              <View style={styles.fieldActions}>
                {fieldActions.map((action) => (
                  <MateuButton
                    key={action.actionId}
                    label={fieldActionLabel(action)}
                    icon={materialIconOf(action.icon)}
                    accessibilityLabel={fieldActionAccessibleName(action, label || fieldId)}
                    buttonStyle="tertiary"
                    size="small"
                    compact
                    disabled={fieldDisabled}
                    onPress={() => {
                      // the value the field holds on screen now (a typed value not yet sent included)
                      const run = fieldActionRun(action, fieldId, localValue !== undefined ? localValue : state[fieldId] ?? metadata.initialValue,
                        stereotype === 'multilingual' ? multilingualLanguage.current : undefined);
                      void controller.runAction(run.actionId, run.parameters, false, false, run.origin);
                    }}
                  />
                ))}
              </View>
            )}
          </>
        );
      })()}
    </View>
  );
}

/** A read-only field value: text (selectable, wraps), "—" when empty, named for screen readers. */
/** A markdown / HTML / rich-text editor: Write (the source) | Preview (it drawn). */
function MarkupEditor({ kind, value, input }: { kind: 'markdown' | 'html' | 'richText'; value: string; onChange: (v: string) => void; input: React.ReactNode }) {
  const [preview, setPreview] = useState(false);
  return (
    <View>
      <SegmentedButtons
        density="small"
        style={styles.markupTabs}
        value={preview ? 'preview' : 'write'}
        onValueChange={(v) => setPreview(v === 'preview')}
        buttons={[
          { value: 'write', label: kind === 'markdown' ? 'Markdown' : 'HTML', showSelectedCheck: false },
          { value: 'preview', label: 'Preview', showSelectedCheck: false },
        ]}
      />
      {preview ? (
        <View style={styles.markupPreview}>
          {value.trim() ? <RichText value={value} kind={kind} /> : <Text style={styles.readOnlyEmpty}>Nothing to preview</Text>}
        </View>
      ) : input}
    </View>
  );
}

function ReadOnlyValue({ label, text, multiline }: { label: string; text: string; multiline?: boolean }) {
  const empty = !text;
  return (
    <Text
      accessible
      accessibilityLabel={`${label}, ${empty ? 'empty' : text}`}
      selectable
      numberOfLines={multiline ? undefined : 3}
      style={[styles.readOnlyValue, empty && styles.readOnlyEmpty]}
    >
      {empty ? '—' : text}
    </Text>
  );
}

/** Table for an array field. Columns come from the wire GridColumn metadata; when a fragment
 *  omits them (edit-mode responses), they derive from the first row's keys. */
/**
 * A grid field with bulk actions (design/backoffice-components.md §4) on a phone: selection mode —
 * a checkbox on each row (a long press on a row selects it too), the selection written to
 * `<fieldId>_selected_items` where the server reads it, and the bulk bar under the rows while any
 * are selected ("{n} selected", the actions — the rest under "More" —, "Clear selection").
 */
function GridWithBulkBar({ fieldId, buttons, state, columns, rows, editable, onChange, rowChanges, readOnly }: {
  rowChanges: RowChanges;
  readOnly: boolean;
  fieldId: string;
  buttons: Record<string, unknown>[];
  state: Record<string, unknown>;
  columns: GridColumnMeta[];
  rows: Record<string, unknown>[];
  editable: boolean;
  onChange: (rows: Record<string, unknown>[]) => void;
}) {
  const controller = useViewController();
  const key = selectionKeyOf(fieldId);
  const [selected, setSelected] = useState<Record<string, unknown>[]>([]);
  const select = (next: Record<string, unknown>[]) => {
    controller.currentComponentState[key] = next;
    setSelected(next);
  };
  // new rows (an action re-rendered the screen): the same rows stay selected, the rest drop out
  useEffect(() => {
    setSelected((s) => {
      const kept = keptSelection(s, rows);
      if (kept.length === s.length && kept.every((r, i) => r === s[i])) return s;
      controller.currentComponentState[key] = kept;
      return kept;
    });
  }, [rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const ctx = { state, appState: controller.session.appState };
  return (
    <View>
      <GridField rowChanges={rowChanges} readOnly={readOnly} columns={columns} rows={rows} editable={editable} onChange={onChange} selection={selected} onSelectionChange={select} />
      <BulkBar
        count={selected.length}
        buttons={buttons}
        ctx={ctx}
        scope={actionScopeOf(ctx, fieldId, selected)}
        runAction={(actionId, parameters) => {
          controller.currentComponentState[key] = selected;
          void controller.runAction(actionId, parameters);
        }}
        onClear={() => select([])}
      />
    </View>
  );
}

function GridField({ columns, rows, editable, onChange, onRowSelected, selection, onSelectionChange, rowChanges, readOnly }: {
  /** @NotCreatable / @NotDeletable on the list: what may be done with its rows. */
  rowChanges: RowChanges;
  readOnly: boolean;
  columns: GridColumnMeta[];
  rows: Record<string, unknown>[];
  editable: boolean;
  onChange: (rows: Record<string, unknown>[]) => void;
  /** @OnRowSelected: tapping a row runs the developer action with _clickedRow (works read-only). */
  onRowSelected?: (row: Record<string, unknown>) => void;
  /** rows selected (a grid with bulk actions): a checkbox per row, select-all in the header */
  selection?: Record<string, unknown>[];
  onSelectionChange?: (rows: Record<string, unknown>[]) => void;
}) {
  const selects = !!onSelectionChange;
  const picked = selection ?? [];
  const all = selectAllState(picked, rows);
  const words = bulkBarWords(uiLocale());
  // editingIndex: -1 closed, rows.length = new row
  const [editingIndex, setEditingIndex] = useState(-1);

  // internal columns (_select, _rowNumber…) are wire plumbing, not data
  const cols: GridColumnMeta[] = (
    columns.length > 0
      ? columns
      : Object.keys(rows[0] ?? {}).map((k) => ({ id: k, label: k }))
  ).filter((c) => !c.id.startsWith('_'));

  const boxOf = (c: GridColumnMeta) => gridColumnBox(c, cols, readOnly);

  // a cell reads as a listing's: its icon, its chip, its tone, its date and money in the UI's locale
  const cell = (c: GridColumnMeta, row: Record<string, unknown>) => {
    const v = row[c.id];
    const style = [styles.gridCell, c.align === 'end' && styles.gridCellEnd, boxOf(c)];
    if (v === null || v === undefined || typeof v === 'boolean') {
      return <Text key={c.id} style={style} numberOfLines={1}>{typeof v === 'boolean' ? (v ? '✓' : '—') : ''}</Text>;
    }
    const col = columnDefsOf([{ metadata: c as unknown as Record<string, unknown> }], undefined)[0];
    if (!col) return null;
    return (
      <View key={c.id} style={[styles.gridCellBox, c.align === 'end' && styles.gridCellBoxEnd, boxOf(c)]}>
        <CellValue col={col} row={row} textStyle={styles.gridCellText} numberOfLines={1} />
      </View>
    );
  };
  const totalled = cols.map((c) => ({ id: c.id, dataType: c.dataType, stereotype: c.stereotype, aggregate: c.aggregate }));
  const totals = totalsOfRows(totalled, rows);
  const footers = totals && buildAggregateFooters(totalled, { aggregates: totals }, undefined);

  const commitRow = (row: Record<string, unknown>) => {
    onChange(withRow(rows, editingIndex, row));
    setEditingIndex(-1);
  };

  const deleteRow = () => {
    onChange(withoutRow(rows, editingIndex));
    setEditingIndex(-1);
  };

  return (
    <View style={styles.gridBox}>
      <View style={[styles.gridRow, styles.gridHeader]}>
        {selects && (
          <TouchableOpacity accessibilityRole="checkbox" accessibilityLabel={words.selectAll}
            accessibilityState={{ checked: all === 'on' ? true : all === 'mixed' ? 'mixed' : false }}
            disabled={rows.length === 0} onPress={() => onSelectionChange!(toggledAll(picked, rows))} style={styles.gridSelect}>
            <MIcon name={all === 'on' ? 'checkbox-marked' : all === 'mixed' ? 'minus-box' : 'checkbox-blank-outline'} size={22} color={all === 'off' ? theme.faint : theme.primary} />
          </TouchableOpacity>
        )}
        {cols.map((c) => (
          <Text key={c.id} style={[styles.gridCell, styles.gridHeaderText, c.align === 'end' && styles.gridCellEnd, boxOf(c)]} numberOfLines={1}>
            {c.label || c.id}
          </Text>
        ))}
      </View>
      {rows.length === 0 && <Text style={styles.gridEmpty}>No data</Text>}
      {rows.map((row, i) => (
        <TouchableOpacity {...buttonA11y()}
          key={i}
          style={[styles.gridRow, i % 2 === 1 && styles.gridRowAlt, selects && picked.includes(row) && styles.gridRowSelected]}
          disabled={!editable && !onRowSelected && !selects}
          // selection mode: a long press selects the row; once some are selected a tap toggles too
          onLongPress={selects ? () => onSelectionChange!(toggledRow(picked, row)) : undefined}
          // an EDITABLE grid (@InlineEditing) edits the tapped row; the default "<field>_selected"
          // selection action the server sends with it answers nothing on a phone — it used to take
          // the tap, so the row form never opened
          onPress={() => {
            if (selects && picked.length > 0) { onSelectionChange!(toggledRow(picked, row)); return; }
            if (editable) setEditingIndex(i); if (onRowSelected) onRowSelected(row);
          }}
        >
          {selects && (
            <TouchableOpacity accessibilityRole="checkbox" accessibilityLabel={words.selectRow.replace('{n}', String(i + 1))}
              accessibilityState={{ checked: picked.includes(row) }}
              onPress={() => onSelectionChange!(toggledRow(picked, row))} style={styles.gridSelect}>
              <MIcon name={picked.includes(row) ? 'checkbox-marked' : 'checkbox-blank-outline'} size={22} color={picked.includes(row) ? theme.primary : theme.faint} />
            </TouchableOpacity>
          )}
          {cols.map((c) => cell(c, row))}
        </TouchableOpacity>
      ))}
      {footers && (
        <View style={[styles.gridRow, styles.gridTotals]}>
          {selects && <View style={styles.gridSelect} />}
          {cols.map((c) => (
            <Text key={c.id} style={[styles.gridCell, styles.gridHeaderText, c.align === 'end' && styles.gridCellEnd, boxOf(c)]} numberOfLines={1}>
              {footers[c.id] ?? ''}
            </Text>
          ))}
        </View>
      )}
      {editable && rowChanges.add && (
        <TouchableOpacity {...buttonA11y()} style={styles.gridAdd} onPress={() => setEditingIndex(rows.length)}>
          <Text style={styles.gridAddText}>+ Add</Text>
        </TouchableOpacity>
      )}
      {editingIndex >= 0 && (
        <GridRowForm
          columns={cols}
          row={rows[editingIndex] ?? {}}
          isNew={editingIndex >= rows.length}
          onSave={commitRow}
          onDelete={deleteRow}
          canDelete={rowChanges.delete}
          onCancel={() => setEditingIndex(-1)}
        />
      )}
    </View>
  );
}

/** Modal row editor: one input per column, typed by the column dataType (falling back to the
 *  current value's type — column dataType is often 'string' even for numeric cells). */
export function GridRowForm({ columns, row, isNew, onSave, onDelete, onCancel, canDelete = true }: {
  canDelete?: boolean;
  columns: GridColumnMeta[];
  row: Record<string, unknown>;
  isNew: boolean;
  onSave: (row: Record<string, unknown>) => void;
  onDelete: () => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<Record<string, unknown>>({ ...row });

  const isBool = (c: GridColumnMeta) =>
    ['bool', 'boolean', 'Boolean'].includes(c.dataType ?? '') || typeof row[c.id] === 'boolean';
  const isNumber = (c: GridColumnMeta) =>
    ['integer', 'int', 'long', 'number', 'double', 'float', 'decimal'].includes(c.dataType ?? '') ||
    typeof row[c.id] === 'number';

  return (
    <Modal accessibilityViewIsModal accessibilityLabel="Edit row" animationType="fade" transparent onRequestClose={onCancel}>
      <View style={styles.rowFormBackdrop}>
        <View style={styles.rowFormCard}>
          <ScrollView>
            {columns.map((c) => (
              <View key={c.id} style={styles.container}>
                {(isBool(c) || (c.editorOptions?.length ?? 0) > 0 || c.dataType === 'date' || c.dataType === 'datetime') && (
                  <PaperText variant="labelLarge" style={styles.label}>{c.label || c.id}</PaperText>
                )}
                {isBool(c) ? (
                  <PaperSwitch
                    accessibilityLabel={c.label || c.id}
                    value={Boolean(draft[c.id])}
                    onValueChange={(v) => setDraft({ ...draft, [c.id]: v })}
                  />
                ) : (c.editorOptions?.length ?? 0) > 0 ? (
                  <OptionsField
                    options={c.editorOptions!}
                    value={draft[c.id] == null ? '' : String(draft[c.id])}
                    editable
                    onChange={(v) => setDraft({ ...draft, [c.id]: v })}
                  />
                ) : c.dataType === 'date' || c.dataType === 'datetime' ? (
                  <DateField
                    value={draft[c.id] == null ? '' : String(draft[c.id])}
                    editable
                    withTime={c.dataType === 'datetime'}
                    onChange={(v) => setDraft({ ...draft, [c.id]: v })}
                  />
                ) : isNumber(c) ? (
                  // the form's own number input: it keeps «12,» while it is typed (Number() gave NaN)
                  <OutlinedDecimalInput
                    label={c.label || c.id}
                    text={draft[c.id] === null || draft[c.id] === undefined ? '' : String(draft[c.id])}
                    keyboardType="decimal-pad"
                    onChangeText={(v) => setDraft({ ...draft, [c.id]: typedNumber(v) })}
                  />
                ) : (
                  <OutlinedInput
                    label={c.label || c.id}
                    value={draft[c.id] === null || draft[c.id] === undefined ? '' : String(draft[c.id])}
                    onChangeText={(v) => setDraft({ ...draft, [c.id]: v })}
                    autoCapitalize="none"
                  />
                )}
              </View>
            ))}
          </ScrollView>
          <View style={styles.rowFormButtons}>
            {!isNew && canDelete && <MateuButton label="Delete" buttonStyle="tertiary" color="error" onPress={onDelete} />}
            <View style={{ flex: 1 }} />
            <MateuButton label="Cancel" buttonStyle="tertiary" onPress={onCancel} />
            <MateuButton label="Save" buttonStyle="primary" onPress={() => onSave(draft)} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

// @RestOptions: the options of a field's REST source, fetched CLIENT-SIDE on mount (and again when
// the interpolated url changes — a state-dependent source); null when the field names no source.
function useSourcedOptions(
  source: FieldMeta['optionsSource'] | undefined,
  fieldId: string,
  state: Record<string, unknown>,
  appState: Record<string, unknown>,
): FetchedOption[] | null {
  const controller = useViewController();
  const [options, setOptions] = useState<FetchedOption[]>([]);
  const resolve = (t: unknown): string => interpolate(String(t ?? ''), { state, appState });
  // Resolve a catalogue `ref` (if any) so the url, the mapping paths and the proxy flag all come
  // from the resolved source — a by-ref surface carries none of its own.
  const resolved = source ? controller.session.sources.resolve(source as Record<string, unknown>) : null;
  const url = resolved ? resolve(resolved.url) : '';
  useEffect(() => {
    if (!source || !resolved) return;
    let cancelled = false;
    // Proxy mode: route through the Mateu server via __restfetch__ (no CORS, secrets server-side);
    // direct fetch otherwise. Both resolve to the same JSON → mapItemsToOptions.
    // A sampled source (sample mode) is never proxied: fetchExternalJson answers it from the sample.
    const jsonPromise = controller.session.sources.viaProxy(source as Record<string, unknown>)
      ? controller.fetchViaProxy('options', fieldId, {}, restSourceCallOf(source as Record<string, unknown>, state, true, controller.session.sources))
      : fetchExternalJson(source as Record<string, unknown>, resolve, (t) => interpolateUrl(String(t ?? ''), { state, appState }), controller.session.sources, state);
    jsonPromise
      .then((json) => { if (!cancelled) setOptions(mapItemsToOptions(json, resolved.itemsPath, resolved.valuePath, resolved.labelPath)); })
      .catch((e) => console.warn('mateu: external options fetch failed', e));
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, !!source]);
  return source ? options : null;
}

function OptionsField({ label, required, error, options: offered, value, editable, onChange, allowCustom }: { allowCustom?: boolean; label?: string; required?: boolean; error?: string; options: Option[]; value: string; editable: boolean; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const options: Option[] = allowCustom ? withTypedOptions(offered, [value]) : offered;
  const selected = options.find((o) => o.value === value);
  const shown = selected?.label ?? (value || 'Select…');

  return (
    <View>
      {/* RN-07: the trigger is named after the FIELD and says its value + whether the list is open
          (it was announced as just the value — "Available, button" — with no field name). */}
      {label ? (
        <OutlinedTrigger
          label={label}
          required={required}
          error={error}
          value={selected?.label ?? value}
          placeholder="Select…"
          icon={open ? 'menu-up' : 'menu-down'}
          expanded={open}
          disabled={!editable}
          accessibilityLabel={`${label}: ${selected?.label ?? (value || 'not selected')}`}
          onPress={() => editable && setOpen(!open)}
        />
      ) : (
        <TouchableOpacity
          {...buttonA11y({ expanded: open, disabled: !editable })}
          style={styles.input}
          onPress={() => editable && setOpen(!open)}
          activeOpacity={editable ? 0.7 : 1}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={!selected ? styles.placeholder : undefined}>{shown}</Text>
            <MIcon name="menu-down" />
          </View>
        </TouchableOpacity>
      )}
      {/* a bottom sheet, Material's way on a phone: a list opened in place pushed the whole form down */}
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={styles.sheetBackdrop}>
          <TouchableOpacity {...buttonA11y({ label: 'Close' })} style={styles.sheetDismiss} onPress={() => setOpen(false)} />
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            {!!label && <PaperText variant="titleMedium" style={styles.sheetTitle} accessibilityRole="header">{label}</PaperText>}
            {allowCustom && (
              <TypedValueInput label={label ?? ''} onTyped={(text) => {
                const pick = typedPick(offered, true, text);
                if (pick !== null) { onChange(pick); setOpen(false); }
              }} />
            )}
            <ScrollView>
              {options.map((opt) => (
                <TouchableOpacity {...buttonA11y({ selected: opt.value === value })}
                  key={opt.value}
                  style={[styles.sheetRow, opt.value === value && styles.dropdownItemSelected]}
                  onPress={() => { onChange(opt.value); setOpen(false); }}
                >
                  <Text style={[styles.sheetRowText, opt.value === value ? styles.dropdownTextSelected : undefined]}>{opt.label}</Text>
                  {opt.value === value && <MIcon name="check" size={20} color={theme.primary} />}
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

// The tree variant of OptionsField (@TreeSelect): nodes with children expand/collapse in place;
// with leavesOnly, tapping a group only toggles it.
function TreeSelectField({ label, options, leavesOnly, value, editable, onChange }: {
  label?: string;
  options: Option[]; leavesOnly: boolean; value: string; editable: boolean; onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [openNodes, setOpenNodes] = useState<string[]>([]);

  const findLabel = (opts: Option[], v: string): string | null => {
    for (const opt of opts) {
      if (opt.value === v) return opt.label;
      const sub = findLabel(opt.children ?? [], v);
      if (sub != null) return sub;
    }
    return null;
  };

  const flatten = (opts: Option[], depth: number): { opt: Option; depth: number }[] =>
    opts.flatMap((opt) => {
      const self = [{ opt, depth }];
      const children = opt.children ?? [];
      return children.length > 0 && openNodes.includes(opt.value)
        ? [...self, ...flatten(children, depth + 1)]
        : self;
    });

  const currentLabel = findLabel(options, value) ?? (value || 'Select…');

  return (
    <View>
      <OutlinedTrigger
        label={label}
        value={value ? currentLabel : ''}
        placeholder="Select…"
        icon={open ? 'menu-up' : 'menu-down'}
        expanded={open}
        disabled={!editable}
        onPress={() => editable && setOpen(!open)}
      />
      {open && (
        <View style={styles.dropdown}>
          <ScrollView style={{ maxHeight: 240 }}>
            {flatten(options, 0).map(({ opt, depth }) => {
              const children = opt.children ?? [];
              const isOpen = openNodes.includes(opt.value);
              const isGroup = children.length > 0;
              return (
                <View key={opt.value} style={[styles.dropdownItem, { paddingLeft: 12 + depth * 16, flexDirection: 'row', alignItems: 'center' }]}>
                  {isGroup ? (
                    <TouchableOpacity {...buttonA11y()}
                      onPress={() => setOpenNodes(isOpen ? openNodes.filter((n) => n !== opt.value) : [...openNodes, opt.value])}
                      style={{ paddingRight: 6 }}
                    >
                      <MIcon name={isOpen ? 'chevron-up' : 'chevron-down'} size={20} />
                    </TouchableOpacity>
                  ) : null}
                  <TouchableOpacity {...buttonA11y()}
                    style={{ flex: 1 }}
                    onPress={() => {
                      if (leavesOnly && isGroup) {
                        setOpenNodes(isOpen ? openNodes.filter((n) => n !== opt.value) : [...openNodes, opt.value]);
                      } else {
                        onChange(opt.value);
                        setOpen(false);
                      }
                    }}
                  >
                    <Text>{opt.label}</Text>
                  </TouchableOpacity>
                </View>
              );
            })}
          </ScrollView>
        </View>
      )}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  fieldError: { paddingHorizontal: 0 },
  fieldHelp: { paddingHorizontal: 0, color: theme.muted },
  fieldActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 2 },
  markupTabs: { marginBottom: 6, alignSelf: 'flex-start' },
  markupPreview: { borderWidth: 1, borderColor: theme.border, borderRadius: 8, padding: 12, minHeight: 120 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 50, marginTop: 6, gap: 12 },
  switchLabel: { flex: 1, color: theme.ink },
  dropdownItemSelected: { backgroundColor: theme.primaryContainer },
  dropdownTextSelected: { color: theme.onPrimaryContainer, fontWeight: '600' },
  plainText: { fontSize: 14, color: theme.ink, paddingVertical: 6 },
  readOnlyValue: { fontSize: 16, color: theme.ink, paddingVertical: 6 },
  readOnlyEmpty: { color: theme.faint },
  // Property-list rows (@Section(propertyList=true))
  propertyCell: { gap: 2, paddingVertical: 4 },
  propertyCellLabel: { fontSize: 12, color: theme.faint },
  propertyCellValue: { fontSize: 16, fontWeight: '600', color: theme.ink },
  propertyRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, paddingVertical: 7, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border },
  propertyRowLabel: { fontSize: 14, color: theme.faint, flexShrink: 0 },
  // flush right on one line; a longer value wraps as a block whose lines start at the same edge
  // (right-aligned, each wrapped line started somewhere else) — the web renderers' rule
  propertyRowValue: { flexShrink: 1, marginLeft: 'auto', fontSize: 14, color: theme.ink, fontWeight: '500', textAlign: 'left' },
  // Bulleted list field (@BulletedList)
  bulletedField: { gap: 2, paddingVertical: 2 },
  bulletedFieldRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingVertical: 2 },
  bulletedFieldDot: { color: theme.faint, lineHeight: 20 },
  bulletedFieldText: { flex: 1, color: theme.ink, fontSize: 14, lineHeight: 20 },
  // the top margin keeps an outlined field's floating label clear of a tight caption above it
  container: { marginTop: 6, marginBottom: 14 },
  containerDense: { marginTop: 2, marginBottom: 6 },
  label: { color: theme.muted, marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: theme.radiusSm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    backgroundColor: theme.white,
    minHeight: 42,
    justifyContent: 'center',
  },
  textarea: { minHeight: 110, textAlignVertical: 'top' },
  placeholder: { color: theme.faint },
  dropdown: {
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 8,
    backgroundColor: theme.surface,
    marginTop: 4,
    overflow: 'hidden',
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    zIndex: 100,
  },
  sheetBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.32)' },
  sheetDismiss: { flex: 1 },
  sheet: { maxHeight: '70%', backgroundColor: theme.surface, borderTopLeftRadius: theme.radiusLg, borderTopRightRadius: theme.radiusLg, paddingBottom: 24 },
  sheetHandle: { alignSelf: 'center', width: 32, height: 4, borderRadius: 2, backgroundColor: theme.border, marginTop: 12, marginBottom: 12 },
  sheetTitle: { color: theme.ink, paddingHorizontal: 24, paddingBottom: 8 },
  sheetRow: { minHeight: 56, paddingHorizontal: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  sheetRowText: { flex: 1, color: theme.ink, fontSize: 16 },
  dropdownItem: { paddingHorizontal: 16, paddingVertical: 14, minHeight: 48, justifyContent: 'center' },
  gridBox: { borderWidth: 1, borderColor: theme.border, borderRadius: theme.radiusSm, overflow: 'hidden' },
  gridRow: { flexDirection: 'row', paddingHorizontal: 8, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: theme.divider },
  gridRowAlt: { backgroundColor: theme.background },
  gridHeader: { backgroundColor: theme.divider },
  gridSelect: { width: 36, minHeight: 24, alignItems: 'center', justifyContent: 'center' },
  gridRowSelected: { backgroundColor: theme.primaryContainer },
  gridHeaderText: { fontWeight: '600', color: theme.ink },
  gridCell: { flex: 1, fontSize: 14, color: theme.ink, paddingHorizontal: 4 },
  gridCellEnd: { textAlign: 'right' },
  gridCellBox: { flex: 1, paddingHorizontal: 4 },
  gridCellBoxEnd: { alignItems: 'flex-end' },
  gridCellText: { fontSize: 14, color: theme.ink },
  gridTotals: { borderTopWidth: 1, borderTopColor: theme.border },
  gridEmpty: { padding: 12, fontSize: 14, color: theme.faint, fontStyle: 'italic' },
  gridAdd: { padding: 10, alignItems: 'center' },
  gridAddText: { color: theme.primary, fontWeight: '600', fontSize: 14 },
  rowFormBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', padding: 24 },
  rowFormCard: { backgroundColor: theme.surface, borderRadius: theme.radiusLg, padding: 24, maxHeight: '80%' },
  rowFormButtons: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  rowFormButton: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: theme.radiusSm, borderWidth: 1, borderColor: theme.border },
  rowFormSave: { backgroundColor: theme.primary, borderColor: theme.primary },
  rowFormSaveText: { color: theme.onFill, fontWeight: '600' },
  rowFormDelete: { borderColor: theme.danger },
  rowFormDeleteText: { color: theme.danger },
}));
