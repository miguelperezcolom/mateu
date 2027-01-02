import React, { createContext, useContext, useEffect, useState } from 'react';
import { stepNavOf } from '../core/stepNav';
import { chromeCatalogue } from '../shared/mateuLib';
import { chromeLanguageOf } from '../core/chromeLanguage';
import { uiLocale } from '../core/money';
import { dialogTexts } from '../core/componentTexts';
import { Modal, Pressable, ScrollView, View, StyleSheet, useWindowDimensions } from 'react-native';
import { TouchableOpacity } from '../ui/Touchable';
import { accordionLook, drawsNothing, segmentsFit, tabLayoutLook } from './patternGaps';
import { Text } from '../ui/Text';
import { ComponentRenderer } from './ComponentRenderer';
import { interpolate } from '../core/expressions';
import { declineLabelOf } from '../core/actionConfirmation';
import { progressFraction } from '../core/uxRules';
import { tabHoldingField, tabPathIndex } from '../core/tabRoutes';
import { tabBadgeOf } from '../core/headerTones';
import { tabPanelDrawn } from '../core/recordEditing';
import { useViewController } from './MateuViewHost';
import { theme, themed } from '../theme';
import { Card, List, ProgressBar, SegmentedButtons, Text as PaperText } from 'react-native-paper';
import { MateuButton, StatusChip } from '../ui/controls';
import { headingA11y } from '../a11y/a11y';
import { buttonA11y } from '../a11y/a11y';
import { popoverOpensOnPress } from './hoverDetails';
import { useOpenHref } from './useOpenHref';
import { badgeIconsOf } from './displayFigures';
import { progressBarColor } from './displayTones';
import { badgeLook } from '../ui/looks';
import { BOX_SIZES, cssToRn } from '../core/cssStyle';
import { isSectionCard, isStickySection, sectionTitleOf } from './sectionIndex';
import { useSectionIndex } from './ScrollContext';

type Dict = Record<string, unknown>;
const meta = (c: unknown): Dict => ((c as Dict)?.['metadata'] as Dict) ?? {};
const childrenOf = (c: unknown): unknown[] => ((c as Dict)?.['children'] as unknown[]) ?? [];

function Children({ component, state }: { component: unknown; state: Dict }) {
  return (
    <>
      {childrenOf(component).map((child, i) => (
        <ComponentRenderer key={i} component={child} state={state} />
      ))}
    </>
  );
}

// ── Sections / cards ──────────────────────────────────────────────────────────
export function SectionRenderer({ component, state }: { component: unknown; state: Dict }) {
  const title = interpolate((meta(component)['title'] as string) ?? '', { state });
  return (
    // a Material outlined card with its title as the card's heading
    <Card mode="outlined" style={styles.card}>
      <Card.Content style={styles.cardContent}>
        {!!title && <PaperText variant="titleMedium" style={styles.cardTitle} {...headingA11y(2)}>{title}</PaperText>}
        <Children component={component} state={state} />
      </Card.Content>
    </Card>
  );
}

export function SubSectionRenderer({ component, state }: { component: unknown; state: Dict }) {
  const title = interpolate((meta(component)['title'] as string) ?? '', { state });
  return (
    <View style={styles.subsection}>
      {!!title && <PaperText variant="titleSmall" style={styles.subTitle} {...headingA11y(3)}>{title}</PaperText>}
      <Children component={component} state={state} />
    </View>
  );
}

const node = (v: unknown): Dict | null => (v && typeof v === 'object' ? (v as Dict) : null);

/** A title/subtitle slot: a plain string, or a component (a Text, usually) drawn in the slot's look. */
function CardSlotText({ value, state, variant, style }: { value: unknown; state: Dict; variant: 'titleMedium' | 'bodyMedium'; style: unknown }) {
  if (typeof value === 'string') {
    return value ? <PaperText variant={variant} style={style as never} {...(variant === 'titleMedium' ? headingA11y(2) : {})}>{interpolate(value, { state })}</PaperText> : null;
  }
  const n = node(value);
  if (!n) return null;
  const m = meta(n);
  // a plain Text in the slot takes the slot's look (the title's weight, the subtitle's muted ink)
  if (m['type'] === 'Text' && !m['container']?.toString().match(/^h[1-6]$/)) {
    return <PaperText variant={variant} style={style as never} {...(variant === 'titleMedium' ? headingA11y(2) : {})}>{interpolate(String(m['text'] ?? ''), { state })}</PaperText>;
  }
  return <ComponentRenderer component={n} state={state} />;
}

/**
 * A Card as vaadin-card draws it: `media` (an image on top, or at the start of a `horizontal`
 * card), a header row — `headerPrefix` (an avatar), the title over the `subtitle`, `headerSuffix`
 * (a price badge) — or a custom `header`, then the content and the footer. `variants`: `elevated`
 * (a raised Material card instead of an outlined one), `horizontal`, `stretchMedia`/`coverMedia`
 * (the media spans the card). Its own `style` width (`18rem`) is kept, bounded by the screen.
 */
export function CardRenderer({ component, state }: { component: unknown; state: Dict }) {
  const m = meta(component);
  // an @Section card on a page keeping a @Toc index: it registers itself as an index entry
  const sections = useSectionIndex();
  const sectionRef = React.useRef<View>(null);
  const sectionTitle = isSectionCard(component) ? sectionTitleOf(component) : '';
  const sticky = isStickySection(component);
  React.useEffect(() => {
    if (!sections || !sectionTitle) return undefined;
    return sections.register({ key: `${sectionTitle}#${String((component as Dict)?.['id'] ?? '')}`, title: sectionTitle, sticky, ref: sectionRef });
  }, [sections, sectionTitle, sticky, component]);
  if (drawsNothing(component)) return null;
  const variants = new Set(((m['variants'] as string[] | undefined) ?? []).map(String));
  const elevated = variants.has('elevated');
  const horizontal = variants.has('horizontal');
  const media = node(m['media']);
  const prefix = node(m['headerPrefix']);
  const suffix = node(m['headerSuffix']);
  const header = node(m['header']);
  const hasTitle = (typeof m['title'] === 'string' && !!m['title']) || !!node(m['title']);
  const hasSubtitle = (typeof m['subtitle'] === 'string' && !!m['subtitle']) || !!node(m['subtitle']);
  const box = cssToRn(((component as Dict)?.['style'] as string) ?? '', CARD_BOX);
  const body = (
    <View style={styles.cardBody}>
      {header ? <ComponentRenderer component={header} state={state} /> : (hasTitle || hasSubtitle || prefix || suffix) ? (
        <View style={styles.cardHeader}>
          {prefix && <View style={styles.cardHeaderSide}><ComponentRenderer component={prefix} state={state} /></View>}
          <View style={styles.cardHeaderText}>
            <CardSlotText value={m['title']} state={state} variant="titleMedium" style={styles.cardTitle} />
            <CardSlotText value={m['subtitle']} state={state} variant="bodyMedium" style={styles.cardSubtitle} />
          </View>
          {suffix && <View style={styles.cardHeaderSide}><ComponentRenderer component={suffix} state={state} /></View>}
        </View>
      ) : null}
      {!!node(m['content']) && <ComponentRenderer component={m['content']} state={state} />}
      <Children component={component} state={state} />
      {!!node(m['footer']) && <View style={styles.cardFooter}><ComponentRenderer component={m['footer']} state={state} /></View>}
    </View>
  );
  return (
    <View ref={sectionRef} collapsable={false} style={[cssToRn(((component as Dict)?.['style'] as string) ?? '', BOX_SIZES), { maxWidth: '100%' }]}>
    <Card mode={elevated ? 'elevated' : 'outlined'} style={[styles.card, elevated ? styles.cardElevated : null, box]}>
      {horizontal ? (
        <View style={styles.cardRow}>
          {media && <View style={styles.cardMediaStart}><ComponentRenderer component={media} state={state} /></View>}
          <View style={styles.cardRowBody}>{body}</View>
        </View>
      ) : (
        // a View, not a fragment: Paper's Card hands its children an `index` prop
        <View>
          {media && <View style={styles.cardMediaTop}><ComponentRenderer component={media} state={state} /></View>}
          {body}
        </View>
      )}
    </Card>
    </View>
  );
}

/** What a card takes from its own style: sizes and looks (never its flex: that is its row's). */
const CARD_BOX = new Set(['background', 'background-color', 'border-radius']);

// ── Tabs ──────────────────────────────────────────────────────────────────────
/** The route keys of the tabs holding the strip being drawn, outermost first (tabRoutes.ts). */
const TabKeyScope = createContext<string[]>([]);

export function TabsRenderer({ component, state }: { component: unknown; state: Dict }) {
  const m = meta(component);
  const tabs = childrenOf(component);
  const controller = useViewController();
  const ancestors = useContext(TabKeyScope);
  const routeKeys = tabs.map((t) => (meta(t)['routeKey'] as string | undefined) ?? undefined);
  // the tab holding the first field a rejected save refused (A3): selected before it takes the focus
  const revealed = () => {
    const fieldId = controller.revealRequest?.fieldId;
    return fieldId && controller.fieldErrors[fieldId] !== undefined ? tabHoldingField(tabs, fieldId) : -1;
  };
  // Initial selection: the refused field's tab, else the tab the route names (its @Tab(key) after
  // the keys of the tabs holding this strip — a deep link /hotels/42/conditions/prices), else the
  // tab marked `active` (@Tab(open=true), or the server's mark for the route), else the first.
  const [selected, setSelected] = useState(() => {
    const reveal = revealed();
    if (reveal >= 0) return reveal;
    const routed = tabPathIndex(controller.currentRoute, ancestors, routeKeys);
    return routed >= 0 ? routed : Math.max(0, tabs.findIndex((t) => meta(t)['active'] === true));
  });
  // a later refusal while this strip stays mounted: reveal its field too
  const revealSeq = controller.revealRequest?.seq;
  const [seenReveal, setSeenReveal] = useState(revealSeq);
  if (revealSeq !== seenReveal) {
    setSeenReveal(revealSeq);
    const reveal = revealed();
    if (reveal >= 0 && reveal !== selected) setSelected(reveal);
  }
  // the tabs shown so far: a lazy tab (@Tab(load = ON_OPEN)) is drawn once shown and then kept, and
  // so is one holding an island (remounted, it would start again and lose what was typed in it)
  const [shown, setShown] = useState<ReadonlySet<number>>(() => new Set([selected]));
  if (!shown.has(selected)) setShown(new Set([...shown, selected]));
  const { width: windowWidth } = useWindowDimensions();
  // the width the tab strip really has (a TabLayout inside a card has less than the window): the
  // window width made segments look like they fit and then cut the labels ("Cont…", "Prefe…")
  const [width, setWidth] = useState(windowWidth - 64);
  const labels = tabs.map((t) => interpolate((meta(t)['label'] as string) ?? '', { state }));
  const tones = tabs.map((t) => tabBadgeOf(meta(t)));
  const badges = tones.map((b) => b.text);
  const look = tabLayoutLook(m['variant']);
  // @Tab(shortcut): the key selects its tab, in place (the web's data-shortcut on vaadin-tab)
  const keyShortcuts = controller.session.keyShortcuts;
  const tabShortcuts = tabs.map((t) => (meta(t)['shortcut'] as string | undefined) ?? '').join('\n');
  useEffect(
    () => keyShortcuts?.register(...tabShortcuts.split('\n').map((shortcut, i) => ({ shortcut, scope: 'screen' as const, run: () => setSelected(i) }))),
    [keyShortcuts, tabShortcuts],
  );
  // a lone tab, or tabs carrying badges: the underlined tab bar (a lone segment is a full-width
  // pill, and a segment has no room for a badge)
  const segments = !badges.some(Boolean) && segmentsFit(labels, width);
  // a guided process goes on from the foot of its step too, not only from the strip above it
  const steps = stepNavOf((component as Dict)?.['id'], selected, tabs.length);
  const stepWords = chromeCatalogue(chromeLanguageOf(uiLocale()));
  return (
    <View style={look.bordered ? styles.tabsBordered : null} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {segments ? (
        // a handful of tabs: Material segmented buttons (each a tab with its selected state)
        <SegmentedButtons
          style={styles.segments}
          value={String(selected)}
          onValueChange={(v) => setSelected(Number(v))}
          density={look.small ? 'small' : undefined}
          buttons={tabs.map((t, i) => ({
            value: String(i),
            label: labels[i],
            accessibilityLabel: labels[i],
            showSelectedCheck: false,
            labelStyle: styles.segmentLabel,
          }))}
        />
      ) : (
        // more: a scrollable underlined tab bar (segments would squeeze the labels)
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={[styles.tabBar, look.minimal ? styles.tabBarMinimal : null]}
          contentContainerStyle={look.centered ? styles.tabBarCentered : null}
          accessibilityRole="tablist"
        >
          {tabs.map((t, i) => (
            <TouchableOpacity
              {...buttonA11y({ role: 'tab', selected: i === selected, label: badges[i] ? `${labels[i]}, ${badges[i]}` : undefined })}
              key={i}
              style={[styles.tab, look.small ? styles.tabSmall : null, i === selected && styles.tabActive]}
              onPress={() => setSelected(i)}
            >
              <View style={styles.tabInner}>
                <Text style={[styles.tabText, look.small ? styles.tabTextSmall : null, i === selected && styles.tabTextActive]}>{labels[i]}</Text>
                {!!badges[i] && <StatusChip label={badges[i]} tone={tones[i].tone ?? (i === selected ? 'primary' : '')} style={styles.tabBadge} />}
              </View>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}
      <View style={[styles.tabContent, look.bordered ? styles.tabContentBordered : null]}>
        {tabs.map((tab, i) =>
          tabPanelDrawn(tab, i, selected, shown) ? (
            <View key={i} style={i === selected ? null : styles.tabPanelHidden}>
              <TabKeyScope.Provider value={routeKeys[i] ? [...ancestors, routeKeys[i] as string] : ancestors}>
                <Children component={tab} state={state} />
              </TabKeyScope.Provider>
            </View>
          ) : null,
        )}
      </View>
      {!!steps && (
        <View style={styles.stepNav}>
          {steps.previous !== null ? <MateuButton label={stepWords.previous} onPress={() => setSelected(steps.previous!)} /> : <View />}
          {steps.next !== null && <MateuButton label={stepWords.next} buttonStyle="primary" onPress={() => setSelected(steps.next!)} />}
        </View>
      )}
    </View>
  );
}

/** A scrollable underlined tab bar over content drawn elsewhere (a page's parts). `selected` -1 = none. */
export function TabStrip({ labels, selected, onSelect }: { labels: string[]; selected: number; onSelect: (index: number) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabBar} accessibilityRole="tablist">
      {labels.map((label, i) => (
        <TouchableOpacity {...buttonA11y({ role: 'tab', selected: i === selected })} key={i} style={[styles.tab, i === selected && styles.tabActive]} onPress={() => onSelect(i)}>
          <Text style={[styles.tabText, i === selected && styles.tabTextActive]}>{label}</Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
}

// ── Accordion ────────────────────────────────────────────────────────────────
export function AccordionRenderer({ component, state }: { component: unknown; state: Dict }) {
  const panels = childrenOf(component);
  const look = accordionLook(meta(component)['variant']);
  const [open, setOpen] = useState<Record<number, boolean>>(() => {
    const o: Record<number, boolean> = {};
    panels.forEach((p, i) => { if (meta(p)['active'] && meta(p)['disabled'] !== true) o[i] = true; });
    return o;
  });
  return (
    <View>
      {panels.map((p, i) => {
        // a disabled panel is shown (dimmed) but never opens — like vaadin-details[disabled]
        const disabled = meta(p)['disabled'] === true;
        const expanded = !disabled && !!open[i];
        return (
          <View key={i} style={[styles.panel, look.filled ? styles.panelFilled : null, disabled ? styles.panelDisabled : null]}>
            <List.Accordion
              title={interpolate((meta(p)['label'] as string) ?? '', { state })}
              expanded={expanded}
              onPress={disabled ? undefined : () => setOpen({ ...open, [i]: !open[i] })}
              style={[styles.panelHeader, look.filled ? styles.panelHeaderFilled : null]}
              titleStyle={[styles.panelTitle, look.small ? styles.panelTitleSmall : null, disabled ? styles.panelTitleDisabled : null]}
              accessibilityLabel={disabled ? `${interpolate((meta(p)["label"] as string) ?? "", { state })}, unavailable` : undefined}
            >
              <View style={styles.panelBody}><Children component={p} state={state} /></View>
            </List.Accordion>
          </View>
        );
      })}
    </View>
  );
}

// ── Split ────────────────────────────────────────────────────────────────────
/**
 * A SplitLayout: its two panes with the divider between them. With a declared height (`height:
 * 12rem`) the box keeps it and each pane scrolls its own content, as on the web. On a phone a
 * horizontal split stacks (two panes side by side in 360dp are each too narrow to read): the
 * panes share the height then. No drag handle — resizing by dragging a 1dp line is no touch target.
 */
export function SplitRenderer({ component, state }: { component: unknown; state: Dict }) {
  const { width } = useWindowDimensions();
  const declaredVertical = (meta(component)['orientation'] as string) === 'vertical';
  const vertical = declaredVertical || width < 600;
  const box = cssToRn(((component as Dict)?.['style'] as string) ?? '', SPLIT_BOX);
  const bounded = typeof box['height'] === 'number';
  const panes = childrenOf(component);
  // a named side panel (masterLabel) has no room beside the other on a phone: it folds behind a button
  const label = declaredVertical ? '' : String(meta(component)['masterLabel'] ?? '');
  if (label && width < 720 && panes.length > 1) {
    return <FoldedSplit label={label} master={panes[0]} detail={panes[1]} state={state} />;
  }
  const masterW = vertical ? undefined : cssToRn(`width: ${String(meta(component)['masterWidth'] ?? '')}`, new Set(['width']))['width'];
  return (
    <View style={[styles.split, { flexDirection: vertical ? 'column' : 'row' }, box, vertical && bounded && !declaredVertical ? { height: undefined } : null]}>
      {panes.map((c, i) => (
        <React.Fragment key={i}>
          {i > 0 && <View style={vertical ? styles.splitDividerH : styles.splitDividerV} />}
          {bounded ? (
            <ScrollView
              style={vertical && !declaredVertical ? { maxHeight: box['height'] as number } : styles.flex1}
              contentContainerStyle={styles.splitPane}
              nestedScrollEnabled
            >
              <ComponentRenderer component={c} state={state} />
            </ScrollView>
          ) : (
            <View style={[i === 0 && masterW !== undefined ? { width: masterW as number } : styles.flex1, styles.splitPane]}><ComponentRenderer component={c} state={state} /></View>
          )}
        </React.Fragment>
      ))}
    </View>
  );
}

/** The side panel of a split layout behind a button with its name; an answer to something chosen in it
 *  draws the view anew, which closes it. */
function FoldedSplit({ label, master, detail, state }: { label: string; master: unknown; detail: unknown; state: Dict }) {
  const [open, setOpen] = useState(false);
  const { session } = useViewController();
  // something chosen in the panel runs an action: the panel has done its part
  useEffect(() => session.activity.subscribeActions(() => setOpen(false)), [session]);
  return (
    <View style={styles.split}>
      <TouchableOpacity {...buttonA11y({ label })} accessibilityState={{ expanded: open }} style={styles.splitOpen} onPress={() => setOpen(true)}>
        <Text style={styles.splitOpenText}>☰  {label}</Text>
      </TouchableOpacity>
      <View style={styles.splitPane}><ComponentRenderer component={detail as never} state={state} /></View>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.drawerRow}>
          <View style={styles.drawer} accessibilityViewIsModal accessibilityLabel={label}>
            <ScrollView contentContainerStyle={styles.splitPane} keyboardShouldPersistTaps="handled">
              <ComponentRenderer component={master as never} state={state} />
            </ScrollView>
          </View>
          <Pressable style={styles.backdrop} accessibilityRole="button" accessibilityLabel={`Close ${label}`} onPress={() => setOpen(false)} />
        </View>
      </Modal>
    </View>
  );
}

const SPLIT_BOX = new Set(['height', 'max-height', 'background', 'background-color', 'border', 'border-radius']);

// ── Badge / Anchor / ProgressBar ────────────────────────────────────────────────
export function BadgeRenderer({ metadata }: { metadata: Dict }) {
  // its iconOnLeft / iconOnRight inside the chip (they were never drawn)
  return <StatusChip label={(metadata['text'] as string) ?? ''} look={badgeLook(metadata)} {...badgeIconsOf(metadata)} />;
}

export function AnchorRenderer({ metadata }: { metadata: Dict }) {
  const openHref = useOpenHref();
  const url = (metadata['url'] as string) ?? '';
  const text = (metadata['text'] as string) ?? url;
  // A relative url is a place in this backend: it opens in the app, whatever its `target` (a new
  // tab is the web's way of keeping the page — here the pushed screen keeps it, under Back); an
  // absolute one is handed to the OS browser (core/linkTarget hrefIntent).
  return (
    <TouchableOpacity {...buttonA11y({ role: 'link' })} onPress={() => openHref(url, text)}>
      <Text style={styles.link}>{text}</Text>
    </TouchableOpacity>
  );
}

export function ProgressBarRenderer({ metadata, state }: { metadata: Dict; state: Dict }) {
  const frac = progressFraction(metadata, state);
  // RN-18: the bar's own text (a wizard sends "Step 2") was dropped, so the bar alone had to say
  // where the user was; and it was invisible to screen readers. Now the text shows above the bar,
  // and the bar is a progressbar with its value.
  const text = (metadata['text'] as string) ?? '';
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={text || undefined}
      accessibilityValue={metadata['indeterminate'] === true ? undefined : { min: 0, max: 100, now: Math.round(frac * 100) }}
    >
      {!!text && <Text style={styles.progressText}>{text}</Text>}
      {/* Paper's bar says it is a progressbar too: the named one above is the only one read */}
      <View aria-hidden importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <ProgressBar progress={frac} indeterminate={metadata['indeterminate'] === true} color={progressBarColor(metadata['theme'] as string | undefined)} style={styles.progressTrack} />
      </View>
    </View>
  );
}

// ── Dialog / ConfirmDialog (styled card) ──────────────────────────────────────────
export function DialogRenderer({ component, state }: { component: unknown; state: Dict }) {
  const m = meta(component);
  return (
    <View style={styles.dialog}>
      {!!m['headerTitle'] && <PaperText variant="headlineSmall" style={styles.dialogTitle}>{m['headerTitle'] as string}</PaperText>}
      {!!m['content'] && typeof m['content'] === 'object' && <ComponentRenderer component={m['content']} state={state} />}
      <Children component={component} state={state} />
      {!!m['footer'] && typeof m['footer'] === 'object' && <ComponentRenderer component={m['footer']} state={state} />}
    </View>
  );
}

/** Set inside a Popover's wrapped component: what pressing the trigger does (toggle the panel). */
export const PopoverTrigger = React.createContext<(() => void) | null>(null);

// ── Popover ───────────────────────────────────────────────────────────────────
/**
 * A popover: the wrapped component, and its content in a small floating panel shown under it.
 * `trigger: "hover"` has no meaning on a touch screen (no pointer to hover with), so a hover
 * popover opens on PRESS exactly like a click one; pressing again closes it.
 */
export function PopoverRenderer({ component, state }: { component: unknown; state: Dict }) {
  const m = meta(component);
  const [open, setOpen] = useState(false);
  const opensOnPress = popoverOpensOnPress(m['trigger']);
  return (
    <View style={styles.popoverHost}>
      <TouchableOpacity
        {...buttonA11y({ expanded: open, hint: open ? 'Hides the details' : 'Shows the details' })}
        disabled={!opensOnPress}
        onPress={() => setOpen(!open)}
      >
        {/* a button it wraps is the popover's trigger: pressing it opens the popover, and runs its
            action only when the view advertises one (the web: an unclaimed id bubbles out, unsent —
            here it was POSTed and answered 403) */}
        <PopoverTrigger.Provider value={opensOnPress ? () => setOpen((o) => !o) : null}>
          {!!m['wrapped'] && typeof m['wrapped'] === 'object' && <ComponentRenderer component={m['wrapped']} state={state} />}
        </PopoverTrigger.Provider>
      </TouchableOpacity>
      {open && !!m['content'] && typeof m['content'] === 'object' && (
        <View style={styles.popoverPanel} accessibilityLiveRegion="polite">
          <ComponentRenderer component={m['content']} state={state} />
        </View>
      )}
    </View>
  );
}

export function ConfirmDialogRenderer({ metadata, state }: { metadata: Dict; state: Dict }) {
  const controller = useViewController();
  const runAction = (actionId: string) => void controller.runAction(actionId);
  const m = dialogTexts(metadata, { state, appState: controller.session.appState, appData: controller.session.appData });
  return (
    <View style={styles.dialog}>
      {!!m['header'] && <PaperText variant="headlineSmall" style={styles.dialogTitle}>{m['header'] as string}</PaperText>}
      {!!m['content'] && typeof m['content'] === 'object' && <ComponentRenderer component={m['content']} state={state} />}
      <View style={styles.dialogFooter}>
        {!!m['canCancel'] && (
          <MateuButton label={declineLabelOf(m)} buttonStyle="tertiary" onPress={() => runAction((m['cancelActionId'] as string) ?? '')} />
        )}
        {!!m['canReject'] && (
          <MateuButton label={(m['rejectText'] as string) ?? 'No'} onPress={() => runAction((m['rejectActionId'] as string) ?? '')} />
        )}
        <MateuButton label={(m['confirmText'] as string) ?? 'OK'} buttonStyle="primary" onPress={() => runAction((m['confirmActionId'] as string) ?? '')} />
      </View>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  stepNav: { flexDirection: 'row', justifyContent: 'space-between', gap: 16, marginTop: 16 },
  card: { backgroundColor: theme.surface, borderColor: theme.border, borderRadius: theme.radiusMd, marginBottom: 16 },
  cardContent: { gap: 10, paddingTop: 16, paddingBottom: 16 },
  cardTitle: { color: theme.ink, fontWeight: '600', marginBottom: 2 },
  cardElevated: { borderWidth: 0 },
  split: { borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border, borderRadius: theme.radiusSm, overflow: 'hidden' },
  splitPane: { padding: 10 },
  splitOpen: { alignSelf: 'flex-start', minHeight: 40, justifyContent: 'center', paddingHorizontal: 12, margin: 4, borderWidth: 1, borderColor: theme.border, borderRadius: theme.radiusSm },
  splitOpenText: { fontSize: 14, fontWeight: '600', color: theme.ink },
  drawerRow: { flex: 1, flexDirection: 'row' },
  drawer: { width: '88%', maxWidth: 352, backgroundColor: theme.white, paddingTop: 44 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' },
  splitDividerV: { width: 1, backgroundColor: theme.border },
  splitDividerH: { height: 1, backgroundColor: theme.border },
  flex1: { flex: 1 },
  cardBody: { gap: 10, padding: 16 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cardHeaderSide: { flexShrink: 0 },
  cardHeaderText: { flex: 1, minWidth: 0 },
  cardSubtitle: { color: theme.muted },
  cardFooter: { marginTop: 4 },
  cardRow: { flexDirection: 'row' },
  cardRowBody: { flex: 1, minWidth: 0 },
  cardMediaTop: { overflow: 'hidden', borderTopLeftRadius: theme.radiusMd, borderTopRightRadius: theme.radiusMd },
  cardMediaStart: { overflow: 'hidden', borderTopLeftRadius: theme.radiusMd, borderBottomLeftRadius: theme.radiusMd, maxWidth: '40%' },
  subsection: { gap: 6, marginVertical: 8 },
  subTitle: { color: theme.muted },
  segments: { marginBottom: 4 },
  segmentLabel: { marginHorizontal: 6 },
  tabBar: { flexGrow: 0, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border },
  tab: { paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 3, borderBottomColor: 'transparent', minHeight: 48, justifyContent: 'center' },
  tabActive: { borderBottomColor: theme.primary },
  tabText: { color: theme.muted, fontWeight: '500' },
  tabTextActive: { color: theme.primary, fontWeight: '600' },
  tabContent: { paddingVertical: 12 },
  // a kept panel (a lazy tab once shown, one holding an island) while another tab is selected
  tabPanelHidden: { display: 'none' },
  tabsBordered: { borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border, borderRadius: theme.radiusMd, overflow: 'hidden' },
  tabContentBordered: { paddingHorizontal: 12 },
  tabBarMinimal: { borderBottomWidth: 0 },
  tabBarCentered: { flexGrow: 1, justifyContent: 'center' },
  tabSmall: { paddingHorizontal: 12, paddingVertical: 8, minHeight: 40 },
  tabTextSmall: { fontSize: 12 },
  tabInner: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tabBadge: { paddingHorizontal: 6, paddingVertical: 0, minHeight: 18 },
  panelFilled: { borderWidth: 0, backgroundColor: theme.background },
  panelHeaderFilled: { backgroundColor: theme.background },
  panelDisabled: { opacity: 0.55 },
  panelTitleSmall: { fontSize: 12 },
  panelTitleDisabled: { color: theme.faint },
  panel: { borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border, borderRadius: theme.radiusMd, marginBottom: 8, overflow: 'hidden', backgroundColor: theme.surface },
  panelHeader: { backgroundColor: theme.surface, paddingVertical: 4 },
  panelTitle: { fontWeight: '600', color: theme.ink },
  panelBody: { paddingHorizontal: 16, paddingBottom: 16 },
  link: { color: theme.primary, textDecorationLine: 'underline' },
  progressText: { fontSize: 14, color: theme.muted, marginBottom: 4 },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: theme.divider, marginBottom: 8 },
  dialog: { backgroundColor: theme.surface, borderRadius: theme.radiusLg, padding: 24, gap: 16, marginVertical: 12, elevation: 3, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
  dialogTitle: { color: theme.ink },
  popoverHost: { alignSelf: 'flex-start' },
  popoverPanel: {
    backgroundColor: theme.white, borderColor: theme.border, borderWidth: 1, borderRadius: theme.radiusSm,
    padding: 10, marginTop: 4, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 }, elevation: 3,
  },
  dialogFooter: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 },
}));
