import { bodyRepeatsBar } from '../core/barTitle';
import { usePagePlace } from './usePagePlace';
import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { TouchableOpacity } from '../ui/Touchable';
import { Text } from '../ui/Text';
import { keyFigureText } from '../core/keyFigure';
import { interpolate } from '../core/expressions';
import { ComponentRenderer } from './ComponentRenderer';
import { useViewController } from './MateuViewHost';
import { theme, themed } from '../theme';
import { Text as PaperText } from 'react-native-paper';
import { MateuButton, StatusChip } from '../ui/controls';
import { badgeLook, toneColors, toneOf } from '../ui/looks';
import { headerToneOf } from '../core/headerTones';
import { buttonA11y } from '../a11y/a11y';
import { useButtonPress } from './useButtonPress';
import { ActionToolbar } from './ToolbarButton';
import { PeerArrows } from './PeerArrows';
import { useAutoPeers } from './useAutoPeers';
import { FIT_CONTENT, InsideVerticalScroll, useBarTitle, useEmbeddedChrome, useFitsContent } from './ScrollContext';

interface ButtonDto {
  actionId?: string;
  id?: string;
  label?: string;
  buttonStyle?: string;
  route?: string;
}

interface Props {
  component: Record<string, unknown>;
  metadata: Record<string, unknown>;
  state: Record<string, unknown>;
}

export function FormRenderer({ component, metadata, state }: Props) {
  const fits = useFitsContent();
  const controller = useViewController();
  const scrollRef = React.useRef<ScrollView>(null);
  const place = usePagePlace(scrollRef);

  // a YAML page's header texts are templates over its state (`title: ${state.name}`)
  // …unless a page template owns the header (WelcomePage, HeroSearchPage…): it draws them in its own
  // banner, the wire still names them for the window title, and `noHeader` says not to repeat them
  // inside a MicroFrontend: its chrome decides (NONE no header, COMPACT the actions only)
  const chrome = useEmbeddedChrome();
  const noHeader = metadata['noHeader'] === true || chrome === 'NONE' || chrome === 'COMPACT';
  const declaredTitle = noHeader ? '' : interpolate((metadata['title'] as string) ?? '', { state });
  // the shell's bar already names the screen (RN-22): the header does not say it twice
  const barTitle = useBarTitle();
  const title = bodyRepeatsBar(declaredTitle, barTitle) ? '' : declaredTitle;
  const subtitle = noHeader ? '' : interpolate((metadata['subtitle'] as string) ?? '', { state });
  const readOnly = Boolean(metadata['readOnly']);
  const buttons = (metadata['buttons'] as ButtonDto[]) ?? [];
  // Header buttons. A form expanded on the device (a static bundle's raw definition) also carries
  // its declared action DEFINITIONS here (`actions:` — id + restAction/steps, no label): those are
  // what its buttons run, not buttons of their own, so an entry with no label is not painted.
  const declared = ((metadata['actions'] as ButtonDto[]) ?? []).filter((a) => !!a?.label);
  // …and its page toolbar (a YAML Form's `toolbar:` — Edit, Delete…): navigation as much as action,
  // so shown on a read-only record too. The way back is the screen's own back arrow, not a button.
  const toolbar = chrome === 'NONE' ? [] : ((metadata['toolbar'] as ButtonDto[]) ?? []).filter((b) => !!b?.label && !isBackButton(b));
  const actions = [...toolbar, ...declared];
  const children = (component['children'] as unknown[]) ?? [];

  const handleAction = (actionId: string) => void controller.runAction(actionId);
  const pressButton = useButtonPress();

  // Children render through the shared dispatcher: nested layouts, sections, grids and fields
  // all reach FormFieldRenderer wired to the controller's live state.
  const renderChild = (child: unknown) => <ComponentRenderer component={child} state={state} />;

  // the canonical header's other pieces (a fluent/YAML Form carries them like a Page): overline,
  // badges, the "last updated" timestamp and the KPI facts — only subtitle and toolbar were drawn
  const overline = noHeader ? '' : interpolate(String(metadata['overline'] ?? ''), { state });
  const timestamp = noHeader ? '' : interpolate(String(metadata['timestamp'] ?? ''), { state });
  const badges = noHeader ? [] : ((metadata['badges'] as Record<string, unknown>[] | undefined) ?? []);
  const kpis = noHeader ? [] : ((metadata['kpis'] as { title?: string; text?: string; tone?: string; dataType?: string; locale?: string }[] | undefined) ?? []);
  // previous / next record: declared (peerNav), else the automatic one of a record reached from a collection
  const autoPeers = useAutoPeers(controller, metadata['peerNav'], noHeader);
  const hasPeers = !noHeader && (!!metadata['peerNav'] || !!autoPeers);
  return (
    <View style={[styles.root, fits && FIT_CONTENT]}>
      {!!(hasPeers || title || subtitle || overline || timestamp || badges.length > 0 || kpis.length > 0 || toolbar.length > 0 || (declared.length > 0 && !readOnly)) && (
        <View style={styles.header}>
          {!!overline && <Text style={styles.overline}>{overline}</Text>}
          {!!title && <PaperText variant="headlineSmall" style={styles.title} accessibilityRole="header">{title}</PaperText>}
          {!!subtitle && <PaperText variant="bodyMedium" style={styles.subtitle}>{subtitle}</PaperText>}
          {!!timestamp && <Text style={styles.timestamp}>{timestamp}</Text>}
          {hasPeers && <PeerArrows controller={controller} metadata={metadata} off={noHeader} />}
          {badges.length > 0 && (
            <View style={styles.badges}>
              {badges.map((b, i) => <StatusChip key={i} label={interpolate(String(b['text'] ?? ''), { state })} look={badgeLook(b)} />)}
            </View>
          )}
          {kpis.length > 0 && (
            <View style={styles.kpis}>
              {kpis.map((k, i) => (
                <View key={i} style={styles.kpi}>
                  <Text style={styles.kpiTitle}>{interpolate(k.title ?? '', { state })}</Text>
                  <Text style={[styles.kpiText, headerToneOf(k.tone) ? { color: toneColors(toneOf(k.tone)).ink } : null]}>{keyFigureText({ text: interpolate(k.text ?? '', { state }), dataType: k.dataType, locale: interpolate(k.locale ?? '', { state }) })}</Text>
                </View>
              ))}
            </View>
          )}
          {(toolbar.length > 0 || (!readOnly && declared.length > 0)) && (
            // Only a button the server marks primary looks primary: a row of equally loud buttons has
            // no hierarchy (Refactoring UI, "not every button is primary"). A ButtonGroup is one
            // trigger opening its buttons as a sheet; what does not fit goes into "More".
            <ActionToolbar style={styles.actionBar} buttons={(readOnly ? toolbar : actions) as Record<string, unknown>[]} ctx={{ state, appState: controller.session.appState }} runAction={(id, parameters) => void controller.runAction(id, parameters)} />
          )}
        </View>
      )}

      <ScrollView ref={scrollRef} contentContainerStyle={styles.fields} keyboardShouldPersistTaps="handled" {...place} scrollEventThrottle={64}>
        <InsideVerticalScroll.Provider value>
        {children.map((child, i) => (
          <View key={i}>{renderChild(child)}</View>
        ))}
        </InsideVerticalScroll.Provider>
      </ScrollView>

      {!readOnly && buttons.length > 0 && (
        <ActionToolbar style={styles.bottomBar} buttons={buttons as Record<string, unknown>[]} ctx={{ state, appState: controller.session.appState }} runAction={(id, parameters) => void controller.runAction(id, parameters)} />
      )}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.surface },
  header: { paddingHorizontal: 16, paddingTop: 20, paddingBottom: 16, backgroundColor: theme.surface, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.divider },
  title: { color: theme.ink, fontWeight: '600' },
  subtitle: { color: theme.muted, marginTop: 4 },
  overline: { fontSize: 12, fontWeight: '600', color: theme.muted, letterSpacing: 0.5, textTransform: 'uppercase', marginBottom: 2 },
  timestamp: { fontSize: 12, color: theme.faint, marginTop: 4 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: 20, marginTop: 10 },
  kpi: { gap: 2 },
  kpiTitle: { fontSize: 12, color: theme.faint },
  kpiText: { fontSize: 16, fontWeight: '600', color: theme.ink },
  actionBar: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 14, gap: 8 },
  fields: { padding: 16, paddingBottom: 24 },
  bottomBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    padding: 16,
    backgroundColor: theme.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.divider,
    gap: 8,
    justifyContent: 'flex-end',
  },
  btnDisabled: { opacity: 0.45 },
  btnPrimary: { backgroundColor: theme.primary, paddingHorizontal: 20, paddingVertical: 10, minHeight: theme.minTouch, justifyContent: 'center', borderRadius: theme.radiusSm },
  btnPrimaryText: { color: theme.onFill, fontWeight: '600', fontSize: 14 },
  btnDefault: { backgroundColor: theme.background, paddingHorizontal: 20, paddingVertical: 10, minHeight: theme.minTouch, justifyContent: 'center', borderRadius: theme.radiusSm, borderWidth: 1, borderColor: theme.border },
  btnDefaultText: { color: theme.ink, fontSize: 14 },
}));

/** A toolbar button that is the way BACK (the web draws it as the header's chevron): a pushed
 *  screen has its own back arrow, so it is not painted as one more button. */
function isBackButton(b: ButtonDto): boolean {
  const id = String(b.actionId ?? b.id ?? '');
  return id === 'back' || id === 'backToList' || id === 'cancel-view';
}
