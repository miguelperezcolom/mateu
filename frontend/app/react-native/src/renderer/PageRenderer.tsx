import { badgeLook, toneColors, toneOf } from '../ui/looks';
import { usePagePlace } from './usePagePlace';
import { headerToneOf } from '../core/headerTones';
import { materialIconOf } from '../ui/wireIcons';
import { bodyRepeatsBar } from '../core/barTitle';
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { TouchableOpacity } from '../ui/Touchable';
import { Text } from '../ui/Text';
import { keyFigureText } from '../core/keyFigure';
import { interpolate } from '../core/expressions';
import { PageBanner } from '../core/MateuViewController';
import { useViewController } from './MateuViewHost';
import { BreadcrumbsRenderer } from './WireComponents';
import { pageTrailCrumbs, trailOf } from '../core/trailCrumbs';
import { crumbIndexOfLevel, recentOfPage, sessionLevelRecents, switchableLevels } from '../core/levelSwitcher';
import { LevelSwitcher } from './LevelSwitcher';
import { ComponentRenderer } from './ComponentRenderer';
import { theme, themed } from '../theme';
import { Chip, FAB, IconButton, Text as PaperText } from 'react-native-paper';
import { showsSectionIndex } from './sectionIndex';
import { DenseFields, MateuButton, StatusChip } from '../ui/controls';
import { buttonA11y, headingA11y } from '../a11y/a11y';
import { RecordSwitcherRenderer } from './RecordSwitcherRenderer';
import { drawsNothing, pageHeaderExtrasOf, switcherOf } from './patternGaps';
import { useAutoPeers } from './useAutoPeers';
import { fabBottom, withoutRedundantBack } from '../core/uxRules';
import { useButtonPress } from './useButtonPress';
import { ActionToolbar } from './ToolbarButton';
import { ScrollEndContext, useScrollEndHost, FIT_CONTENT, InsideVerticalScroll, PageShowsToolbar, SectionIndex, useEmbeddedChrome, type SectionEntry, type SectionRegistry, useBarTitle, useFitsContent, useScreenHasBack } from './ScrollContext';
import { uniqueButtons } from './patternGaps';
import { splitSections } from '../core/pageSections';
import { TabStrip } from './ContainerRenderer';
import { bulkBarActionIds, withoutBulkActions } from '../core/bulkBar';

interface ButtonDto {
  actionId?: string;
  id?: string;
  label?: string;
  buttonStyle?: string;
  color?: string | null;
  disabled?: boolean;
  route?: string;
}

interface Props {
  component: Record<string, unknown>;
  metadata: Record<string, unknown>;
  state: Record<string, unknown>;
  data: unknown;
}

const BANNER_COLORS: Record<string, { bg: string }> = themed(() => ({
  info: { bg: theme.infoBg },
  success: { bg: theme.successBg },
  warning: { bg: theme.warningBg },
  danger: { bg: theme.dangerBg },
  error: { bg: theme.dangerBg },
}));

/** Page banners: the static @Banner list (metadata) + action-returned banners (controller),
 *  rendered below the header. Closeable ones dismiss locally; timeoutSeconds auto-dismisses. */
function Banners({ metadata, state }: { metadata: Record<string, unknown>; state: Record<string, unknown> }) {
  const controller = useViewController();
  const staticBanners = (metadata['banners'] as PageBanner[]) ?? [];
  const all = [...staticBanners, ...controller.actionBanners];
  const [dismissed, setDismissed] = useState<number[]>([]);

  useEffect(() => {
    const timers = all
      .map((b, i) => ({ b, i }))
      .filter(({ b }) => (b.timeoutSeconds ?? 0) > 0)
      .map(({ b, i }) => setTimeout(() => setDismissed((d) => [...d, i]), b.timeoutSeconds! * 1000));
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all.length]);

  if (all.length === 0) return null;
  return (
    <View style={styles.banners}>
      {all.map((banner, i) => {
        if (dismissed.includes(i)) return null;
        const colors = BANNER_COLORS[String(banner.theme ?? 'info').toLowerCase()] ?? BANNER_COLORS.info;
        return (
          <View key={i} style={[styles.banner, { backgroundColor: colors.bg }]}>
            <View style={{ flex: 1 }}>
              {!!banner.title && <Text style={styles.bannerTitle}>{interpolate(banner.title, { state })}</Text>}
              {!!banner.description && <Text style={styles.bannerText}>{interpolate(banner.description, { state })}</Text>}
            </View>
            {banner.hasCloseButton && (
              <IconButton icon="close" size={18} hitSlop={8} style={styles.bannerClose} accessibilityLabel="Dismiss notice" onPress={() => setDismissed((d) => [...d, i])} />
            )}
          </View>
        );
      })}
    </View>
  );
}

export function PageRenderer({ component, metadata, state, data }: Props) {
  const fits = useFitsContent();
  const controller = useViewController();
  const runAction = (actionId: string) => void controller.runAction(actionId);
  const ctx = { state, data, appState: controller.session.appState };

  // a page template that owns the header (WelcomePage, HeroSearchPage…) draws its title in its own
  // banner: the wire still names it, for the window title, and `noHeader` says not to repeat it
  // inside a MicroFrontend: its chrome decides (NONE no header, COMPACT the actions only, PAGE no trail)
  const chrome = useEmbeddedChrome();
  const noHeader = metadata['noHeader'] === true || chrome === 'NONE' || chrome === 'COMPACT';
  const declaredTitle = noHeader ? '' : interpolate((metadata['title'] as string) ?? (metadata['pageTitle'] as string) ?? '', ctx);
  // the shell's bar already names the screen (RN-22): the header does not say it twice
  const barTitle = useBarTitle();
  const title = bodyRepeatsBar(declaredTitle, barTitle) ? '' : declaredTitle;
  const subtitle = noHeader ? '' : interpolate((metadata['subtitle'] as string) ?? '', ctx);
  // the same button twice (a listing's toolbar folded in more than once) is one button
  // …and «Back to list» stands down when the screen already has a back arrow (RN-26)
  const screenHasBack = useScreenHasBack();
  // …and what a listing of the page draws in its bulk bar (§4) is drawn there, not here
  const allToolbar = chrome === 'NONE' ? [] : withoutBulkActions(withoutRedundantBack(uniqueButtons((metadata['toolbar'] as ButtonDto[]) ?? []), screenHasBack) as unknown as Record<string, unknown>[], bulkBarActionIds(component)) as unknown as ButtonDto[];
  // the page's parts (a MasterDetailView's) are tabs under the header, not actions of the page
  const { sections: parts, selected: part, rest: toolbar } = splitSections(allToolbar);
  const buttons = (metadata['buttons'] as ButtonDto[]) ?? [];
  const badges = noHeader ? [] : (metadata['badges'] as { text?: string; color?: string }[]) ?? [];
  const kpis = noHeader ? [] : (metadata['kpis'] as { title?: string; text?: string; tone?: string; dataType?: string; locale?: string }[]) ?? [];
  const fabs = (metadata['fabs'] as { id?: string; label?: string; actionId?: string; icon?: string }[]) ?? [];
  const children = (component['children'] as unknown[]) ?? [];
  // Record/context switcher (PageDto.switcher): a compact selector under the title.
  const switcher = noHeader ? null : switcherOf(metadata);
  // overline / title placeholder / "last updated" / previous-next record (the canonical header)
  const extras = noHeader ? pageHeaderExtrasOf({}, '') : pageHeaderExtrasOf(metadata, declaredTitle);
  const openPeer = (label: string, route: string) =>
    controller.session.openView({ label, route, consumedRoute: '', serverSideType: '' });
  // no declared peerNav: the automatic previous / next of a record reached from a collection
  const auto = useAutoPeers(controller, metadata['peerNav'], noHeader);
  const peers = extras.peers ?? (auto ? {
    prev: { label: auto.prev.label, route: auto.prev.step && !auto.busy ? 'auto' : null },
    next: { label: auto.next.label, route: auto.next.step && !auto.busy ? 'auto' : null },
  } : null);
  const pressPeer = (side: 'prev' | 'next', label: string, route: string) =>
    (!extras.peers && auto ? auto.go(side) : openPeer(label, route));

  const handleAction = (actionId: string) => runAction(actionId);
  const onlyListing =
    children.length === 1 &&
    ((children[0] as Record<string, unknown>)?.['metadata'] as Record<string, unknown> | undefined)?.['type'] === 'Crud';
  const pressButton = useButtonPress();

  // @Toc: the @Section cards register here; the index (a row of chips ABOVE the scrolling body, so
  // it never scrolls away — the phone's take on the web's sticky side index and pinned sections,
  // which on a 360dp screen would cover the content) jumps to a section
  const scrollRef = React.useRef<ScrollView>(null);
  const scrollEnd = useScrollEndHost();
  const place = usePagePlace(scrollRef);
  const contentRef = React.useRef<View>(null);
  const [sections, setSections] = useState<SectionEntry[]>([]);
  const registry = React.useMemo<SectionRegistry>(() => ({
    register: (entry) => {
      setSections((all) => [...all.filter((e) => e.key !== entry.key), entry]);
      return () => setSections((all) => all.filter((e) => e.key !== entry.key));
    },
  }), []);
  const jumpTo = (entry: SectionEntry) => {
    const target = entry.ref.current as View | null;
    const content = contentRef.current;
    if (!target || !content) return;
    target.measureLayout(content, (_x, y) => scrollRef.current?.scrollTo({ y: Math.max(0, y - 8), animated: true }), () => {});
  };
  const indexEntries = [...sections.filter((s) => s.sticky), ...sections.filter((s) => !s.sticky)];
  const showIndex = !onlyListing && showsSectionIndex(metadata['toc'], sections.length);

  // the page's breadcrumb trail (BreadcrumbsSupplier / the derived trail) unless it opts out — it
  // was never drawn; and the page's HEADER components (HeaderSupplier: a listing's drop zones…)
  const declaredCrumbs = (metadata['breadcrumbs'] as Record<string, unknown>[] | undefined) ?? [];
  // declared breadcrumbs win; else the server's trail of the levels navigated (navigation in depth)
  const trail = declaredCrumbs.length > 0 || Number(metadata['level'] ?? 0) > 0 ? [] : (trailOf(data).length ? trailOf(data) : trailOf(controller.rendered?.data));
  const trailCrumbList = trail.length === 0 ? [] : pageTrailCrumbs(trail, declaredTitle, controller.session.chatApp.menu);
  const crumbs = metadata['noBreadcrumbs'] === true || chrome
    ? []
    : declaredCrumbs.length > 0
      ? declaredCrumbs
      : trailCrumbList.slice(0, -1).map((c) => ({ text: c.text, link: c.route }));
  const currentCrumb = declaredCrumbs.length > 0 ? title : (trailCrumbList[trailCrumbList.length - 1]?.text ?? title);
  // the switcher on a record crumb (navigation in depth §7): crumb ↔ trail level, the menu path in
  // place of the first level counted; a record page shown is a recent of its level
  const switchers = new Map<number, number>();
  if (trailCrumbList.length > 0 && declaredCrumbs.length === 0 && !(metadata['noBreadcrumbs'] === true || chrome)) {
    for (const level of switchableLevels(trail)) {
      const at = crumbIndexOfLevel(trail.length, trailCrumbList.length, level);
      if (at >= 0) switchers.set(at, level);
    }
  }
  const pageRecent = recentOfPage(trail, declaredTitle);
  useEffect(() => {
    if (pageRecent) sessionLevelRecents.note(pageRecent.key, pageRecent.route, pageRecent.label);
  }, [pageRecent?.key, pageRecent?.route, pageRecent?.label]);
  const crumbSwitcher = (i: number) => {
    const level = switchers.get(i);
    if (level === undefined) return null;
    return <LevelSwitcher trail={trail} index={level} label={trailCrumbList[i]?.text ?? ''} />;
  };
  const headerComponents = (metadata['header'] as unknown[] | undefined) ?? [];
  // a page whose body draws nothing (only its buttons, say) gets no empty band between dividers
  const bodyEmpty = children.every(drawsNothing);
  return (
    // @Compact (the page style's --mateu-compact marker): dense fields, tighter rows
    <DenseFields.Provider value={/--mateu-compact:\s*1/.test(String(component['style'] ?? ''))}>
    <View style={[styles.root, fits && FIT_CONTENT]}>
      {(!!title || !!subtitle || toolbar.length > 0 || !!switcher || !!extras.overline || !!extras.placeholder || !!peers || crumbs.length > 0) && (
        <View style={styles.header}>
          {crumbs.length > 0 && <BreadcrumbsRenderer metadata={{ breadcrumbs: crumbs, currentItemText: currentCrumb }} after={switchers.size > 0 ? crumbSwitcher : undefined} />}
          {!!extras.overline && <Text style={styles.overline}>{extras.overline}</Text>}
          {!declaredTitle && !!extras.placeholder && (
            <PaperText variant="headlineSmall" style={[styles.title, styles.placeholder]} {...headingA11y(1)}>{extras.placeholder}</PaperText>
          )}
          {!!title && (
            // Marked as a heading so the rotor / reading controls can jump between screens'
            // sections instead of forcing a linear read from the top.
            <PaperText variant="headlineSmall" style={styles.title} {...headingA11y(1)}>{title}</PaperText>
          )}
          {!!switcher && <RecordSwitcherRenderer switcher={switcher} />}
          {!!subtitle && <PaperText variant="bodyMedium" style={styles.subtitle}>{subtitle}</PaperText>}
          {!!extras.timestamp && <Text style={styles.timestamp}>{extras.timestamp}</Text>}
          {!!peers && (
            <View style={styles.peers}>
              {(['prev', 'next'] as const).map((side) => {
                const peer = peers[side];
                if (!peer) return null;
                const disabled = !peer.route;
                return (
                  <MateuButton
                    key={side}
                    label={peer.label}
                    icon={side === 'prev' ? 'chevron-left' : 'chevron-right'}
                    accessibilityLabel={peer.label ? `${side === 'prev' ? 'Previous' : 'Next'}: ${peer.label}` : side === 'prev' ? 'Previous' : 'Next'}
                    disabled={disabled}
                    compact
                    onPress={() => peer.route && pressPeer(side, peer.label, peer.route)}
                  />
                );
              })}
            </View>
          )}
          {badges.length > 0 && (
            <View style={styles.badges}>
              {badges.map((b, i) => (
                <StatusChip key={i} label={interpolate(b.text ?? '', ctx)} look={badgeLook(b)} />
              ))}
            </View>
          )}
          {kpis.length > 0 && (
            <View style={styles.kpis}>
              {kpis.map((k, i) => (
                <View key={i} style={styles.kpi}>
                  <Text style={[styles.kpiText, headerToneOf(k.tone) ? { color: toneColors(toneOf(k.tone)).ink } : null]}>{keyFigureText({ text: interpolate(k.text ?? '', ctx), dataType: k.dataType, locale: interpolate(k.locale ?? '', ctx) })}</Text>
                  <Text style={styles.kpiTitle}>{interpolate(k.title ?? '', ctx)}</Text>
                </View>
              ))}
            </View>
          )}
          {toolbar.length > 0 && (
            // a ButtonGroup is one trigger opening its buttons as a sheet; what does not fit goes into "More"
            <ActionToolbar style={styles.toolbar} buttons={toolbar as Record<string, unknown>[]} ctx={ctx} runAction={(id, parameters) => void controller.runAction(id, parameters)} />
          )}
        </View>
      )}

      {parts.length > 0 && (
        <TabStrip
          labels={parts.map((b) => interpolate(b.label ?? '', ctx))}
          selected={part}
          onSelect={(i) => i !== part && void controller.runAction(parts[i].actionId as string, (parts[i] as { parameters?: Record<string, unknown> }).parameters)}
        />
      )}

      {headerComponents.length > 0 && (
        <View style={styles.headerComponents}>
          {headerComponents.map((c, i) => <ComponentRenderer key={i} component={c} state={state} data={data} />)}
        </View>
      )}

      <Banners metadata={metadata} state={state} />

      {onlyListing ? (
        // a page that is just a listing (an AutoCrud's page) IS the listing: edge to edge, scrolling
        // by itself — inside the padded body it was an inset panel and its list a virtualized list
        // nested in a ScrollView
        <PageShowsToolbar.Provider value={toolbar.length > 0}>
          <ComponentRenderer component={children[0]} state={state} data={data} />
        </PageShowsToolbar.Provider>
      ) : bodyEmpty ? null : (
        <>
        {showIndex && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tocBar} contentContainerStyle={styles.tocBarContent} accessibilityRole="toolbar" accessibilityLabel="Sections">
            {indexEntries.map((s) => (
              <Chip key={s.key} compact icon={s.sticky ? 'pin-outline' : undefined} onPress={() => jumpTo(s)} style={styles.tocChip} accessibilityLabel={`Go to ${s.title}`}>
                {s.title}
              </Chip>
            ))}
          </ScrollView>
        )}
        <ScrollView ref={scrollRef} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" {...place} onScroll={(e) => { place.onScroll(e); scrollEnd.onScroll(e); }} scrollEventThrottle={64}>
          <View ref={contentRef} collapsable={false}>
          <SectionIndex.Provider value={registry}>
          <InsideVerticalScroll.Provider value><ScrollEndContext.Provider value={scrollEnd.end}><PageShowsToolbar.Provider value={toolbar.length > 0}>
          {children.map((child, i) => (
            <ComponentRenderer key={i} component={child} state={state} data={data} />
          ))}
          </PageShowsToolbar.Provider></ScrollEndContext.Provider></InsideVerticalScroll.Provider>
          </SectionIndex.Provider>
          </View>
        </ScrollView>
        </>
      )}


      {buttons.length > 0 && (
        <ActionToolbar style={[styles.bottomBar, bodyEmpty && styles.bottomBarFlush]} buttons={buttons as Record<string, unknown>[]} ctx={ctx} runAction={(id, parameters) => void controller.runAction(id, parameters)} />
      )}
      {/* AFTER the bottom bar and lifted above it: drawn before it (and at the same height) the
          bar covered the floating button — a tap on it pressed the page's Save instead. */}
      {fabs.length > 0 && (
        <View style={[styles.fabStack, { bottom: fabBottom(buttons.length > 0) }]} pointerEvents="box-none">
          {fabs.map((fab, i) => (
            fab.label ? (
              <FAB key={i} icon={materialIconOf(fab.icon)} label={interpolate(fab.label, ctx)} accessibilityLabel={interpolate(fab.label, ctx)} onPress={() => handleAction(fab.actionId ?? fab.id ?? '')} />
            ) : (
              <FAB key={i} icon={materialIconOf(fab.icon) ?? "plus"} accessibilityLabel={fab.actionId || fab.id || "Action"} onPress={() => handleAction(fab.actionId ?? fab.id ?? '')} />
            )
          ))}
        </View>
      )}
    </View>
    </DenseFields.Provider>
  );
}

const styles = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.surface },
  headerComponents: { paddingHorizontal: 16, paddingTop: 12, gap: 8 },
  header: { paddingHorizontal: 16, paddingTop: 20, paddingBottom: 16, backgroundColor: theme.surface, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.divider },
  title: { color: theme.ink, fontWeight: '600' },
  subtitle: { color: theme.muted, marginTop: 4 },
  overline: { fontSize: 12, color: theme.muted, letterSpacing: 0.5, textTransform: 'uppercase', marginBottom: 2 },
  placeholder: { opacity: 0.45 },
  timestamp: { fontSize: 12, color: theme.muted, marginTop: 4 },
  peers: { flexDirection: 'row', gap: 8, marginTop: 8 },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 14, gap: 8 },
  body: { padding: 16, paddingBottom: 24 },
  banners: { paddingHorizontal: 16, paddingTop: 12, gap: 8 },
  banner: { flexDirection: 'row', alignItems: 'flex-start', borderRadius: theme.radiusMd, padding: 12, gap: 8 },
  bannerTitle: { fontWeight: '700', fontSize: 14, color: theme.ink, marginBottom: 2 },
  bannerText: { fontSize: 14, color: theme.ink },
  bannerClose: { margin: -6 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  badge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 12 },
  badgeText: { fontSize: 11, fontWeight: '600', color: theme.ink },
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginTop: 10 },
  kpi: { alignItems: 'flex-start' },
  kpiText: { fontSize: 22, fontWeight: '700', color: theme.ink },
  kpiTitle: { fontSize: 11, color: theme.faint },
  fabStack: { position: 'absolute', right: 16, bottom: 24, gap: 12, alignItems: 'flex-end' },
  bottomBarFlush: { borderTopWidth: 0 },
  tocBar: { flexGrow: 0, flexShrink: 0, minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.divider, backgroundColor: theme.surface },
  tocBarContent: { gap: 8, paddingHorizontal: 16, paddingVertical: 8, alignItems: 'center' },
  tocChip: { backgroundColor: theme.background },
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
  btnPrimary: { backgroundColor: theme.primary, paddingHorizontal: 20, paddingVertical: 10, minHeight: theme.minTouch, justifyContent: 'center', borderRadius: theme.radiusSm },
  btnPrimaryText: { color: theme.onFill, fontWeight: '600', fontSize: 14 },
  btnDefault: { backgroundColor: theme.background, paddingHorizontal: 20, paddingVertical: 10, minHeight: theme.minTouch, justifyContent: 'center', borderRadius: theme.radiusSm, borderWidth: 1, borderColor: theme.border },
  btnDefaultText: { color: theme.ink, fontSize: 14 },
  btnDisabled: { opacity: 0.45 },
}));
