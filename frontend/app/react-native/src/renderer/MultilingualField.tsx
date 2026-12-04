import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { HelperText, SegmentedButtons, Switch as PaperSwitch } from 'react-native-paper';
import { MateuButton, OutlinedInput } from '../ui/controls';
import { Text } from '../ui/Text';
import { theme, themed } from '../theme';
import { uiLocale } from '../core/money';
import {
  initialLanguage, isWritten, languageName, mergeTranslations, multilingualConfigOf, preferredText,
  requestTranslations, snapshotOf, textsOf, translateParameters, translationTargets, withText,
  type TranslatingController, type Texts,
} from '../core/multilingual.ts';
import { multilingualTexts } from '../core/multilingualTexts.ts';

/**
 * `@Multilingual` (stereotype `multilingual`, EXPERIMENTAL): one field with a language switch (the
 * UI's language first), "show all languages" and — while the server offers it — Translate and an
 * "auto" switch. The rules are the web's (libs/mateu multilingual.ts, one copy): a translation lands
 * only on a language that still holds what it held when it was asked; auto never writes over a
 * language a person wrote. `onLanguage` tells the field's @FieldAction buttons the language shown.
 */
export function MultilingualField({ fieldId, label, value, attributes, editable, required, error, controller, onChange, onLanguage }: {
  fieldId: string;
  label: string;
  value: unknown;
  attributes: unknown;
  editable: boolean;
  required: boolean;
  error?: string;
  controller: TranslatingController;
  onChange: (texts: Texts) => void;
  onLanguage?: (language: string) => void;
}) {
  const t = multilingualTexts(uiLocale());
  const config = multilingualConfigOf(attributes);
  const languages = config.languages;
  const texts = textsOf(value);
  const latest = useRef(texts);
  latest.current = texts;
  const [chosen, setChosen] = useState<string | undefined>(undefined);
  const [showAll, setShowAll] = useState(false);
  const [machine, setMachine] = useState<Set<string>>(new Set());
  const [auto, setAuto] = useState<boolean | undefined>(undefined);
  const [translating, setTranslating] = useState(false);
  const [failed, setFailed] = useState(false);
  const current = chosen && languages.includes(chosen) ? chosen : initialLanguage(languages, uiLocale());
  const canTranslate = editable && !!config.translateActionId && config.translatable && languages.length > 1;
  const autoOn = auto ?? config.autoTranslate;
  useEffect(() => { onLanguage?.(current); }, [current, onLanguage]);

  const typed = (language: string, text: string) => {
    if (machine.has(language)) setMachine((m) => { const n = new Set(m); n.delete(language); return n; });
    onChange(withText(latest.current, language, text));
  };

  const translate = (source: string, explicit: boolean) => {
    const now = latest.current;
    if (!canTranslate || translating || !isWritten(now[source])) return;
    const targets = translationTargets(config, source, now, machine, explicit);
    if (!targets.length) return;
    const asked = snapshotOf(now, targets);
    setTranslating(true);
    setFailed(false);
    requestTranslations(controller, config.translateActionId!, translateParameters(now[source], source, targets))
      .then((translations) => {
        if (!translations) { setFailed(true); return; }
        const merged = mergeTranslations(latest.current, machine, translations, asked);
        setMachine(merged.machine);
        if (merged.changed) onChange(merged.texts);
      })
      .catch(() => setFailed(true))
      .finally(() => setTranslating(false));
  };

  const committed = (language: string) => {
    if (autoOn && canTranslate && !machine.has(language)) translate(language, false);
  };

  const input = (language: string) => {
    const name = languageName(language, uiLocale());
    const main = language === languages[0];
    return (
      <OutlinedInput
        key={language}
        label={`${name}${machine.has(language) ? ` · ${t.machine}` : ''}`}
        required={required && main}
        // the message itself is under the field (FormFieldRenderer): only the outline turns red here
        error={main && error ? ' ' : undefined}
        value={texts[language] ?? ''}
        placeholder={t.missing}
        multiline={config.multiline}
        numberOfLines={config.multiline ? 3 : undefined}
        accessibilityLabel={label ? `${label} (${name})` : name}
        onChangeText={(text: string) => typed(language, text)}
        onBlur={() => committed(language)}
      />
    );
  };

  return (
    <View style={styles.field}>
      {languages.length > 1 && !showAll && (
        <SegmentedButtons
          density="small"
          value={current}
          onValueChange={(v) => setChosen(v)}
          buttons={languages.map((l) => ({
            value: l,
            label: `${l.toUpperCase()}${machine.has(l) ? '*' : ''}`,
            accessibilityLabel: `${t.language}: ${languageName(l, uiLocale())}`,
          }))}
        />
      )}
      <View style={styles.tools}>
        {languages.length > 1 && (
          <MateuButton label={showAll ? t.showOne : t.showAll} buttonStyle="tertiary" size="small" compact
            onPress={() => setShowAll(!showAll)} />
        )}
        {canTranslate && (
          <>
            <MateuButton label={translating ? t.translating : t.translate} size="small" compact
              accessibilityLabel={t.translateFrom(languageName(current, uiLocale()))}
              loading={translating} disabled={translating || !isWritten(texts[current])}
              onPress={() => translate(current, true)} />
            <View style={styles.auto}>
              <PaperSwitch value={autoOn} onValueChange={setAuto} color={theme.primary} accessibilityLabel={t.auto} />
              <Text style={styles.autoText}>{t.auto}</Text>
            </View>
          </>
        )}
      </View>
      {editable
        ? (showAll ? languages.map((l) => input(l)) : input(current))
        : showAll
          ? languages.map((l) => (
            <View key={l} style={styles.readRow}>
              <Text style={styles.readName}>{languageName(l, uiLocale())}</Text>
              <Text>{texts[l] || '—'}</Text>
            </View>
          ))
          : <Text>{preferredText(texts, current) || '—'}</Text>}
      {failed && <HelperText type="error" accessibilityLiveRegion="polite">{t.translateFailed}</HelperText>}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  field: { gap: 6 },
  tools: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  auto: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  autoText: { fontSize: 14 },
  readRow: { gap: 2, marginBottom: 4 },
  readName: { fontSize: 12, color: theme.muted },
}));
