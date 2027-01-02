import { filledMarkdown, isConversation, isMessageBox } from '../shared/mateuLib';
import { ConversationRenderer, MessageBox } from './ConversationRenderer';
import React from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Image } from './BackendImage';
import { BOX_LOOKS, BOX_SIZES, cssToRn } from '../core/cssStyle';
import { materialIconOf } from '../ui/wireIcons';
import { TouchableOpacity } from '../ui/Touchable';
import { Text } from '../ui/Text';
import { CrudRenderer } from './CrudRenderer';
import { interpolate } from '../core/expressions';
import { resolvedComponent } from '../core/componentTexts';
import { wireButtonAlignSelf } from '../core/phoneLayout';
import { useButtonPress } from './useButtonPress';
import { PendingAware } from './usePendingAction';
import { islandSession } from '../core/MateuSession';
import { resolvedPreviewOf } from '../core/resolvedMicroFrontends';
import { buttonGroupMembers, splitButtonParts } from '../core/buttonGroup';
import { SplitMenuButton } from './SplitMenuButton';
import { ActionMenuButton } from './ActionMenu';
import { uiLocale } from '../core/money';
import { actionMenuWords, actionScopeOf, itemConfirmation, runConfirmed, triggerState, type ActionNode } from '../core/actionMenus';
import { RichText } from './FieldWidgets';
import { textEmphasis } from './displayFigures';
import { ChartRenderer } from './ChartRenderer';
import { isHtmlText } from '../../../../web/monorepo/libs/mateu/src/mateu/ui/infra/ui/htmlText.ts';
import { htmlToMarkdown } from './htmlText';
import { MarkdownView } from './MarkdownView';
import { useOpenHref } from './useOpenHref';
import { FormFieldRenderer } from './FormFieldRenderer';
import { propertyCellColumns } from '../core/bulkBar';
import { FormRenderer } from './FormRenderer';
import { LayoutRenderer } from './LayoutRenderer';
import { PageRenderer } from './PageRenderer';
import {
  SectionRenderer, SubSectionRenderer, CardRenderer, TabsRenderer, AccordionRenderer,
  SplitRenderer, BadgeRenderer, AnchorRenderer, ProgressBarRenderer, DialogRenderer, ConfirmDialogRenderer,
  PopoverRenderer, PopoverTrigger,
} from './ContainerRenderer';
import {
  MetricCardRenderer, ScoreboardRenderer, DashboardPanelRenderer, DashboardLayoutRenderer,
} from './DashboardRenderer';
import {
  FoldoutRenderer, HeroSectionRenderer, EmptyStateRenderer, SkeletonRenderer, GanttRenderer, KanbanRenderer,
  TimelineRenderer, ProgressStepsRenderer, StatRenderer, CalendarRenderer, PricingTableRenderer,
  OrgChartRenderer, HeatmapRenderer, FunnelRenderer, TrendChartRenderer, FeatureGridRenderer,
  TestimonialsRenderer, FaqRenderer, CalloutCardRenderer, CommentThreadRenderer, FileListRenderer,
  ChecklistRenderer,
  ComparisonCardRenderer,
  EntityHeaderRenderer, MeterRenderer, TaskProgressRenderer, StatusListRenderer, BulletedListRenderer, NoticeRenderer, TaskQueueRenderer,
  ResourceGridRenderer, OfferCardRenderer, AddOnPickerRenderer, LedgerRenderer, PaymentPickerRenderer,
  ProcessMonitorRenderer,
} from './DisplayRenderer';
import { PlanningBoardRenderer } from './PlanningBoardRenderer';
import { ActionPanelRenderer } from './ActionPanelRenderer';
import { LinkCloudRenderer } from './LinkCloudRenderer';
import { isInlinePanel } from './linkCloud';
import { RecordMergeRenderer } from './RecordMergeRenderer';
import { MatrixGridRenderer } from './MatrixGridRenderer';
import { MapRenderer } from './MapRenderer';
import { DropZoneRenderer } from './DropZoneRenderer';
import { EmptyState, MetricCard, PlanningBoard, Skeleton } from '../api/metadata';
import { MateuViewHost, useViewController } from './MateuViewHost';
import { theme, themed } from '../theme';
import { MateuButton } from '../ui/controls';
import { buttonA11y, headingA11y, imageA11y } from '../a11y/a11y';
import { headingLevel } from '../core/uxRules';
import { ruledHidden } from '../core/ruledHidden';
import { isSectionEmptied } from '../shared/mateuLib';
import { CodeRenderer } from './CodeRenderer';

// h1–h6 sizes on the renderer's type scale (22 = page title, then 20/18/16/15/14)
const HEADING_SIZES = [22, 20, 18, 16, 15, 14];
import { resolveCustomComponent } from './customComponents';
import {
  AvatarGroupRenderer, AvatarRenderer, BoardLayoutRenderer, BoardLayoutRowRenderer, BpmnRenderer, BreadcrumbRenderer,
  BreadcrumbsRenderer, CarouselRenderer, ChatRenderer, ContentLayoutRenderer, ContextMenuRenderer, CookieConsentRenderer,
  DetailsRenderer, DirectoryRenderer, DrawerInlineRenderer, ElementRenderer, GridColumnRenderer,
  GridRenderer, IconRenderer, LabelledChildrenRenderer, MasterDetailRenderer, MenuBarRenderer, MessageInputRenderer,
  MessageListRenderer, NestedAppRenderer, NotFoundRenderer, NotificationRenderer, ResponsiveGridRenderer,
  TooltipRenderer, VirtualListRenderer,
} from './WireComponents';
import { FormEditorRenderer, WorkflowEditorRenderer } from './DefinitionEditors';

interface Props {
  component: unknown;
  state: Record<string, unknown>;
  data?: unknown;
}

/** A chart whose `actionId` is pressed on the view it is in. */
function ChartPress({ metadata, style }: { metadata: Record<string, unknown>; style: string }) {
  const controller = useViewController();
  const actionId = String(metadata['actionId'] ?? '');
  return <ChartRenderer metadata={metadata} style={style} onPoint={actionId ? (parameters) => void controller.runAction(actionId, parameters) : undefined} />;
}

function HtmlText({ html }: { html: string }) {
  const openHref = useOpenHref();
  return <MarkdownView value={htmlToMarkdown(html)} onRouteLink={(route) => openHref(route, route)} />;
}

export function ComponentRenderer({ component, state, data }: Props) {
  if (!component) return null;

  const comp = component as Record<string, unknown>;
  const type = (comp['type'] as string) ?? 'ClientSide';

  if (type === 'ServerSide') {
    // A nested ServerSide inside a rendered tree is an embedded ISLAND (an @Inline
    // orchestrator, a CustomField adapter, an overlay's content): it gets its own
    // controller so its state/actions never clobber the host view's.
    return <ServerSideIsland component={comp} />;
  }

  return <Ruled component={comp} state={state} data={data}><ClientSideComponent component={comp} state={state} data={data} /></Ruled>;
}

/** A node a rule hid (by its id), or a section whose fields are all hidden, draws nothing. */
function Ruled({ component, state, data, children }: { component: Record<string, unknown>; state: Record<string, unknown>; data: unknown; children: React.ReactElement }) {
  const controller = useViewController();
  const hidden = ruledHidden(controller.fieldAttributes as never, state, data);
  const id = String(component['id'] ?? '');
  return (id && id !== 'fieldId' && hidden[`${id}.hidden`]) || isSectionEmptied(component as never, hidden) ? null : children;
}

function ServerSideIsland({ component }: { component: Record<string, unknown> }) {
  // the island runs in the session of the view it sits in (a remote micro frontend's own island
  // talks to the remote, not to the app's backend)
  const host = useViewController();
  // the view it sits in: a validated action there posts this island when it takes part (_hostSave)
  return <MateuViewHost session={host.session} serverSideNode={component} embedded hostView={host} />;
}

/**
 * A federated remote app (MicroFrontend): host it in its own MateuViewHost. When it declares its
 * own baseUrl we spin a dedicated session for that origin; otherwise it shares the host session.
 */
function MicroFrontendIsland({ metadata }: { metadata: Record<string, unknown> }) {
  const { session } = useViewController();
  const baseUrl = (metadata['baseUrl'] as string) ?? '';
  const remoteSession = React.useMemo(() => islandSession(session, baseUrl), [baseUrl, session]);
  // its declared chrome (NONE / COMPACT / PAGE) reaches the page inside it (MateuViewHost provides
  // it and sends it as embeddedChrome), and its own box style (a dashed frame, padding) is drawn around it
  const chrome = typeof metadata['chrome'] === 'string' && metadata['chrome'] ? (metadata['chrome'] as string).toUpperCase() : null;
  const box = cssToRn(String(metadata['style'] ?? ''), DIV_BOX);
  return (
    <View style={box}>
    <MateuViewHost
      session={remoteSession}
      target={{
        label: '',
        route: (metadata['route'] as string) ?? '',
        consumedRoute: (metadata['consumedRoute'] as string) ?? '',
        serverSideType: (metadata['serverSideType'] as string) ?? '',
      }}
      // resolved by the host (resolve = SERVER): painted without asking; its actions still go to
      // the island's own session — the remote
      preview={resolvedPreviewOf(metadata)}
      embedded
      chrome={chrome}
    />
    </View>
  );
}

/** Set by a FullWidth: the wire buttons it holds stretch across the row (wireButtonAlignSelf). */
const FullWidthContext = React.createContext(false);

/** The types whose drawer here interpolates its own texts too. */
const INTERPOLATED_AGAIN: ReadonlySet<string> = new Set(['ActionPanel', 'Tooltip']);

function ClientSideComponent({ component: declared, state, data }: { component: Record<string, unknown>; state: Record<string, unknown>; data: unknown }) {
  const inFullWidth = React.useContext(FullWidthContext);
  const popoverTrigger = React.useContext(PopoverTrigger);
  const controller = useViewController();
  const pressButton = useButtonPress();
  const runAction = (actionId: string) => void controller.runAction(actionId);

  const component = resolvedComponent(declared, { state, data: data ?? controller.rendered.data, appState: controller.session.appState, appData: controller.session.appData }, INTERPOLATED_AGAIN);
  const metadata = (component['metadata'] as Record<string, unknown>) ?? {};
  const metaType = (metadata['type'] as string) ?? '';
  // what a `${…}` in a text or a label reads: the state, the view's data, the app's state and data
  // (`${data.lastUpdate}` / `${appState.language}` stayed empty — only the state was offered)
  const textCtx = { state, data: data ?? controller.rendered.data, appState: controller.session.appState, appData: controller.session.appData };

  const renderComponent = (comp: unknown, st: Record<string, unknown>, onStateChange: (id: string, v: unknown) => void) => (
    <ComponentRenderer component={comp} state={st} />
  );

  switch (metaType) {
    case 'Page':
      return <PageRenderer component={component} metadata={metadata} state={state} data={data} />;

    case 'Form':
      return <FormRenderer component={component} metadata={metadata} state={state} />;

    case 'Crud':
      return <CrudRenderer component={component} metadata={metadata} state={state} data={data} />;

    case 'FormField':
      return (
        <FormFieldRenderer
          metadata={metadata as any}
          state={state}
          onStateChange={(fieldId, value) => controller.putState(fieldId, value)}
          error={controller.fieldErrors[(metadata['fieldId'] as string) ?? '']}
        />
      );

    case 'FormLayout':
    case 'VerticalLayout': {
      // a dense header (§4): every field a property cell → one grid of them, 2 a row on a phone
      const cells = metaType === 'FormLayout' ? propertyCellsOf(component) : null;
      if (cells) {
        return <PropertyCells cells={cells} declared={Number((metadata as Record<string, unknown>)['maxColumns'] ?? 4) || 4} render={(c) => renderComponent(c, state, () => {})} />;
      }
      return (
        <LayoutRenderer
          component={component}
          state={state}
          onStateChange={() => {}}
          renderComponent={renderComponent}
          direction="column"
        />
      );
    }

    case 'FormRow':
    case 'HorizontalLayout':
      return (
        <LayoutRenderer
          component={component}
          state={state}
          onStateChange={() => {}}
          renderComponent={renderComponent}
          direction="row"
          formRow={metaType === 'FormRow'}
        />
      );

    case 'Button': {
      // A content button runs its action only when somebody claims it (the view advertises it, it
      // bubbles to the crud/opener, or a flow runs it) — the web's rule. A YAML `{type: Button,
      // label: Primary}` with no action carries only the label's echo: sent, it answered 403.
      const runClaimed = (a: string, p?: Record<string, unknown>) => {
        if (controller.claimsButtonAction(a)) void controller.runAction(a, p);
      };
      // its enabledWhen / visibleWhen / disabledReason / confirm (hierarchical actions, core actionTree)
      const actionScope = actionScopeOf(textCtx);
      // a ButtonGroup in content: ONE trigger opening its buttons as an action sheet (the web's dropdown)
      if (buttonGroupMembers(metadata)) {
        return (
          <ActionMenuButton trigger={metadata as unknown as ActionNode} scope={actionScope} ctx={textCtx} run={runClaimed}
            buttonStyle={metadata['buttonStyle'] as string | undefined} color={metadata['color'] as string | undefined}
            size={metadata['size'] as string | undefined} />
        );
      }
      // a split button in content: the primary + a ▾ opening the rest
      const split = splitButtonParts(metadata);
      if (split) {
        return (
          <SplitMenuButton primary={split.primary} more={split.more} ctx={textCtx} scope={actionScope}
            run={runClaimed} />
        );
      }
      const actState = triggerState(metadata as unknown as ActionNode, actionScope);
      if (!actState.visible) return null;
      const id =(metadata['actionId'] as string) ?? (metadata['id'] as string) ?? '';
      const label = interpolate((metadata['label'] as string) ?? id, textCtx);
      // Button.parameters travel with the dispatched action (e.g. the conflict dialog's
      // keep-mine/take-theirs buttons) — same contract as the web's buttonRenderer.
      const parameters = (metadata['parameters'] as Record<string, unknown> | undefined) ?? undefined;
      // disabled (e.g. a wizard's Toggle.disabled affordance): shown but inert. buttonStyle picks
      // the emphasis — primary filled, tertiary a borderless text button (section Add/Edit/View more).
      // A button with a `route` NAVIGATES (like the web): its ${…} must all resolve to a value,
      // else the button is disabled — never a navigation to "/p/" nor a fall-through to the action.
      const press = pressButton(metadata, { state, data }, () => runClaimed(id, parameters), label);
      const disabled = !actState.enabled || press.disabled;
      const confirmed = (go: () => void) => () => void runConfirmed(actState.confirm,
        (q) => controller.session.confirmAction(itemConfirmation(q, { ...metadata, label }, actionMenuWords(uiLocale()))), go);
      const onPress = popoverTrigger
        ? () => {
            popoverTrigger();
            if (metadata['route'] || controller.advertises(id)) confirmed(press.onPress)();
          }
        : confirmed(press.onPress);
      return (
        // while its action is in flight the button shows busy and takes no second press
        <PendingAware actionId={id}>
          {(pending, busy) => (
            <MateuButton
              label={label}
              buttonStyle={metadata['buttonStyle'] as string | undefined}
              color={metadata['color'] as string | undefined}
              size={metadata['size'] as string | undefined}
              icon={materialIconOf(metadata['iconOnLeft'] as string | undefined)}
              iconRight={materialIconOf(metadata['iconOnRight'] as string | undefined)}
              disabled={disabled || pending}
              loading={busy.busy}
              busyText={busy.busyText(label)}
              accessibilityLabel={!actState.enabled && actState.reason ? `${label}, ${actState.reason}` : undefined}
              accessibilityHint={actState.reason ?? undefined}
              onPress={onPress}
              style={{ alignSelf: wireButtonAlignSelf(inFullWidth) }}
            />
          )}
        </PendingAware>
      );
    }

    case 'Text': {
      const text = interpolate((metadata['text'] as string) ?? '', textCtx);
      // Text size: xl/l/s/xs enlarge or reduce the font; m (or absent) applies nothing.
      const TEXT_SIZES: Record<string, number> = { xl: 22, l: 18, s: 12.5, xs: 11 };
      const size = TEXT_SIZES[(metadata['size'] as string) ?? ''];
      // RN-17: a Text in an h1–h6 container IS a heading (a wizard's title arrives as an h2): it
      // gets a heading's size and weight and is exposed as a header to the screen reader's
      // heading navigation — it used to render as body text, flush against the screen edge.
      // variants: b = bold, i = italic
      const emphasis = textEmphasis(metadata['variants']);
      const level = headingLevel(metadata['container'] as string | undefined);
      if (level > 0) {
        return (
          <Text style={[styles.heading, { fontSize: HEADING_SIZES[level - 1] }, size ? { fontSize: size } : null, emphasis]} {...headingA11y(level)}>
            {text}
          </Text>
        );
      }
      // a `div` Text is HTML (the web's rule): its basics drawn natively, no tag left, no web view
      if (isHtmlText(metadata['container'], text)) return <HtmlText html={text} />;
      return <Text style={[styles.text, size ? { fontSize: size } : null, emphasis]}>{text}</Text>;
    }

    // A horizontal divider line (<hr>) separating contents inside a section or form.
    case 'Separator':
      return <View style={styles.separator} />;

    case 'FormSection':
      return <SectionRenderer component={component} state={state} />;
    case 'FormSubSection':
      return <SubSectionRenderer component={component} state={state} />;
    case 'Card':
      return <CardRenderer component={component} state={state} />;
    case 'TabLayout':
      return <TabsRenderer component={component} state={state} />;
    case 'AccordionLayout':
      return <AccordionRenderer component={component} state={state} />;
    case 'SplitLayout':
      return <SplitRenderer component={component} state={state} />;
    // FULL WIDTH: what it holds spans the row — a button in it fills the row (it kept its natural width)
    case 'FullWidth':
      return (
        <FullWidthContext.Provider value>
          <LayoutRenderer component={component} state={state} onStateChange={() => {}} renderComponent={renderComponent} direction="column" />
        </FullWidthContext.Provider>
      );
    // A Scroller with a height scrolls by itself (its items no longer run down the page)
    case 'Scroller':
      return <ScrollerRenderer component={component} state={state} renderComponent={renderComponent} />;
    case 'Div': {
      // a Div's `content` is its text (a styled block of plain text) — it used to be dropped
      const content = metadata['content'];
      if (typeof content === 'string' && content.trim()) {
        return (
          <View style={cssToRn((component['style'] as string) ?? '', DIV_BOX)}>
            <Text style={styles.text}>{interpolate(content, { state })}</Text>
            <LayoutRenderer component={{ ...component, style: null }} state={state} onStateChange={() => {}} renderComponent={renderComponent} direction="column" />
          </View>
        );
      }
      return (
        <LayoutRenderer component={component} state={state} onStateChange={() => {}} renderComponent={renderComponent} direction="column" />
      );
    }
    case 'Container':
      return (
        <LayoutRenderer component={component} state={state} onStateChange={() => {}} renderComponent={renderComponent} direction="column" />
      );
    case 'Badge':
      return <BadgeRenderer metadata={metadata} />;
    case 'Anchor':
      return <AnchorRenderer metadata={metadata} />;
    case 'ProgressBar':
      return <ProgressBarRenderer metadata={metadata} state={state} />;
    case 'Dialog':
      return <DialogRenderer component={component} state={state} />;
    case 'ConfirmDialog':
      return <ConfirmDialogRenderer metadata={metadata} state={state} />;
    // Popover: on touch both triggers open on press (no hover) — see PopoverRenderer.
    case 'Popover':
      return <PopoverRenderer component={component} state={state} />;

    case 'MetricCard':
      return <MetricCardRenderer metadata={metadata as unknown as MetricCard} />;
    case 'Scoreboard':
      return <ScoreboardRenderer component={component} state={state} />;
    case 'DashboardPanel':
      return <DashboardPanelRenderer component={component} state={state} />;
    case 'DashboardLayout':
      return <DashboardLayoutRenderer component={component} state={state} />;
    case 'FoldoutLayout':
      return <FoldoutRenderer component={component} state={state} />;
    case 'HeroSection':
      return <HeroSectionRenderer component={component} state={state} />;
    case 'EmptyState':
      return <EmptyStateRenderer metadata={metadata as unknown as EmptyState} />;
    case 'Skeleton':
      return <SkeletonRenderer metadata={metadata as unknown as Skeleton} />;
    case 'Chart':
      return <ChartPress metadata={metadata} style={(component['style'] as string) ?? ''} />;
    case 'Gantt':
      return <GanttRenderer component={component} />;
    case 'Kanban':
      return <KanbanRenderer component={component} />;
    case 'Timeline':
      return <TimelineRenderer component={component} />;
    case 'ProgressSteps':
      return <ProgressStepsRenderer component={component} />;
    case 'Stat':
      return <StatRenderer component={component} />;
    case 'Calendar':
      return <CalendarRenderer component={component} />;
    case 'PricingTable':
      return <PricingTableRenderer component={component} />;
    case 'OrgChart':
      return <OrgChartRenderer component={component} />;
    case 'Heatmap':
      return <HeatmapRenderer component={component} />;
    case 'Funnel':
      return <FunnelRenderer component={component} />;
    case 'TrendChart':
      return <TrendChartRenderer component={component} />;
    case 'FeatureGrid':
      return <FeatureGridRenderer component={component} />;
    case 'Testimonials':
      return <TestimonialsRenderer component={component} />;
    case 'Faq':
      return <FaqRenderer component={component} />;
    case 'CalloutCard':
      return <CalloutCardRenderer component={component} />;
    case 'CommentThread':
      return <CommentThreadRenderer component={component} />;
    case 'FileList':
      return <FileListRenderer component={component} />;
    case 'Checklist':
      return <ChecklistRenderer component={component} />;
    case 'ComparisonCard':
      return <ComparisonCardRenderer component={component} />;
    case 'EntityHeader':
      return <EntityHeaderRenderer component={component} />;
    case 'Meter':
      return <MeterRenderer component={component} />;
    case 'TaskProgress':
      return <TaskProgressRenderer component={component} />;
    case 'StatusList':
      return <StatusListRenderer component={component} />;
    case 'BulletedList':
      return <BulletedListRenderer component={component} />;
    case 'Notice':
      return <NoticeRenderer component={component} state={state} renderComponent={renderComponent} />;
    case 'TaskQueue':
      return <TaskQueueRenderer component={component} />;
    case 'ResourceGrid':
      return <ResourceGridRenderer component={component} />;
    case 'OfferCard':
      return <OfferCardRenderer component={component} />;
    case 'AddOnPicker':
      return <AddOnPickerRenderer component={component} />;
    case 'Ledger':
      return <LedgerRenderer component={component} />;
    case 'PaymentPicker':
      return <PaymentPickerRenderer component={component} />;
    case 'ProcessMonitor':
      return <ProcessMonitorRenderer component={component} />;
    case 'ActionPanel':
      if (isInlinePanel(metadata)) return <LinkCloudRenderer metadata={metadata} state={state} />;
      return <ActionPanelRenderer metadata={metadata} state={state} />;
    case 'RecordMerge':
      return <RecordMergeRenderer metadata={metadata} />;
    case 'MatrixGrid':
      return <MatrixGridRenderer id={String(component['id'] ?? '')} metadata={metadata} state={state as Record<string, unknown> | null | undefined} />;
    case 'Map':
      return <MapRenderer metadata={metadata} />;
    case 'DropZone':
      return <DropZoneRenderer component={component} state={state} renderComponent={renderComponent} />;
    case 'PlanningBoard':
      return <PlanningBoardRenderer metadata={metadata as unknown as PlanningBoard} />;

    case 'Markdown':
      return <RichText value={filledMarkdown((metadata['markdown'] as string) ?? '', textCtx) ?? ''} kind="markdown" />;
    case 'Image': {
      // src/alt may be templates over the page state (a YAML record page shows `${state.image}`)
      const src = interpolate((metadata['src'] as string) ?? '', { state });
      const alt = metadata['alt'] == null ? undefined : interpolate(String(metadata['alt']), { state });
      // the two shapes a page template asks for: a round avatar, a 4:3 photo
      const css = String(component['style'] ?? '');
      const shape = /border-radius:\s*50%/.test(css) ? styles.imageRound : /aspect-ratio:\s*4\s*\/\s*3/.test(css) ? styles.imagePhoto : styles.image;
      // its own declared width / max-width / radius (`max-width: 24rem`, `width: 6rem` in a card's media)
      const declared = cssToRn(css, IMAGE_BOX);
      return src && !src.includes('${') ? (
        <Image
          source={{ uri: src }}
          style={[shape, declared, typeof declared['width'] === 'number' && shape === styles.image ? { height: (declared['width'] as number) * 0.75 } : null]}
          resizeMode={shape === styles.image ? 'contain' : 'cover'}
          {...imageA11y(alt)}
        />
      ) : null;
    }
    case 'Code':
      return <CodeRenderer metadata={metadata} content={(c) => (c ? <ComponentRenderer component={c as never} state={state} data={data} /> : null)} />;
    case 'CustomField':
      // ComponentAdapter's nested island / a custom field: render its content node.
      // ComponentAdapter's nested island / a custom field: its content node, under its label
      if (!metadata['content']) return null;
      return (
        <View style={styles.customField}>
          {!!metadata['label'] && <Text style={styles.customFieldLabel}>{interpolate(String(metadata['label']), { state })}</Text>}
          <ComponentRenderer component={metadata['content']} state={state} />
        </View>
      );
    case 'MicroFrontend':
      return <MicroFrontendIsland metadata={metadata} />;

    // ── the rest of the wire catalogue (WireComponents.tsx) ──
    case 'App':
      return <NestedAppRenderer metadata={metadata} />;
    case 'Grid':
      return <GridRenderer component={component} state={state} data={data} />;
    // a column (or a column group) outside its Grid/Crud: just its header text
    case 'GridGroupColumn':
    case 'GridColumn':
      return <GridColumnRenderer metadata={metadata} />;
    case 'VirtualList':
      return <VirtualListRenderer component={component} metadata={metadata} state={state} data={data} />;
    case 'Details':
      return <DetailsRenderer metadata={metadata} state={state} data={data} />;
    case 'Breadcrumbs':
      return <BreadcrumbsRenderer metadata={metadata} />;
    case 'Breadcrumb':
      return <BreadcrumbRenderer metadata={metadata} />;
    case 'Avatar':
      return <AvatarRenderer metadata={metadata} />;
    case 'AvatarGroup':
      return <AvatarGroupRenderer metadata={metadata} />;
    case 'Icon':
      return <IconRenderer metadata={metadata} />;
    case 'MenuBar':
      return <MenuBarRenderer metadata={metadata} />;
    case 'ContextMenu':
      return <ContextMenuRenderer metadata={metadata} state={state} data={data} />;
    case 'Tooltip':
      return <TooltipRenderer metadata={metadata} state={state} data={data} />;
    case 'Directory':
      return <DirectoryRenderer metadata={metadata} />;
    case 'MasterDetailLayout':
      return <MasterDetailRenderer component={component} state={state} data={data} />;
    case 'CarouselLayout':
      return <CarouselRenderer component={component} metadata={metadata} state={state} data={data} />;
    case 'ContentLayout':
      return <ContentLayoutRenderer component={component} metadata={metadata} state={state} data={data} />;
    case 'ResponsiveGrid':
      return <ResponsiveGridRenderer component={component} metadata={metadata} state={state} data={data} />;
    case 'BoardLayout':
      return <BoardLayoutRenderer component={component} state={state} data={data} />;
    case 'BoardLayoutRow':
      return <BoardLayoutRowRenderer component={component} state={state} data={data} />;
    case 'BoardLayoutItem':
    case 'FormItem':
    case 'Tab':
    case 'AccordionPanel':
      return <LabelledChildrenRenderer component={component} state={state} data={data} />;
    case 'Chat':
      return <ChatRenderer metadata={metadata} />;
    case 'MessageList':
      // a plain list of messages keeps its look; one that is a conversation gets the conversation
      return isConversation(metadata)
        ? <ConversationRenderer component={component as Record<string, unknown>} metadata={metadata} state={(state ?? {}) as Record<string, unknown>} data={data} />
        : <MessageListRenderer metadata={metadata} />;
    case 'MessageInput':
      return isMessageBox(metadata) ? <MessageBox metadata={metadata} /> : <MessageInputRenderer metadata={metadata} />;
    case 'NotFound':
      return <NotFoundRenderer metadata={metadata} />;
    case 'Drawer':
      return <DrawerInlineRenderer metadata={metadata} state={state} data={data} />;
    case 'Notification':
      return <NotificationRenderer metadata={metadata} />;
    case 'CookieConsent':
      return <CookieConsentRenderer metadata={metadata} />;
    case 'Element':
      return <ElementRenderer metadata={metadata} state={state} data={data} />;
    case 'Bpmn':
      return <BpmnRenderer metadata={metadata} />;
    case 'Workflow':
      return <WorkflowEditorRenderer component={component as Record<string, unknown>} />;
    case 'FormEditor':
      return <FormEditorRenderer component={component as Record<string, unknown>} />;

    case 'CustomComponent': {
      // The per-renderer escape hatch (#14): a registered renderer paints it; otherwise degrade to a
      // visible placeholder that still shows the slotted children (never a broken screen).
      const name = (metadata['name'] as string) ?? '';
      const props = (metadata['props'] as Record<string, unknown>) ?? {};
      const kids = ((component['children'] as unknown[]) ?? []).map((c, i) => (
        <ComponentRenderer key={i} component={c} state={state} />
      ));
      const custom = resolveCustomComponent(name);
      if (custom) return <>{custom(props, kids)}</>;
      return (
        <View>
          <Text style={styles.unknown}>Custom component “{name}” is not registered on this renderer</Text>
          {kids}
        </View>
      );
    }

    default: {
      if (metaType) {
        return <Text style={styles.unknown}>Unsupported component: {metaType}</Text>;
      }
      // No type: try to render children as vertical layout
      return (
        <LayoutRenderer
          component={component}
          state={state}
          onStateChange={() => {}}
          renderComponent={renderComponent}
          direction="column"
        />
      );
    }
  }
}

const DIV_BOX = new Set([...BOX_LOOKS, ...BOX_SIZES]);
const IMAGE_BOX = new Set(['width', 'max-width', 'height', 'max-height', 'border-radius']);

/**
 * A Scroller: with a height (or max-height) in its style it is a box of that height that scrolls
 * its own content — nested in the screen's scroll (nestedScrollEnabled, for Android); without one
 * it is a plain column, as on the web (a Scroller with no height never scrolls there either).
 */
function ScrollerRenderer({ component, state, renderComponent }: {
  component: Record<string, unknown>; state: Record<string, unknown>;
  renderComponent: (comp: unknown, st: Record<string, unknown>, onStateChange: (id: string, v: unknown) => void) => React.ReactNode;
}) {
  const box = cssToRn((component['style'] as string) ?? '', DIV_BOX);
  const bounded = typeof box['height'] === 'number' || typeof box['maxHeight'] === 'number';
  const inner = { ...component, style: null };
  if (!bounded) {
    return (
      <View style={box}>
        <LayoutRenderer component={inner} state={state} onStateChange={() => {}} renderComponent={renderComponent} direction="column" />
      </View>
    );
  }
  return (
    <ScrollView style={box} nestedScrollEnabled showsVerticalScrollIndicator>
      <LayoutRenderer component={inner} state={state} onStateChange={() => {}} renderComponent={renderComponent} direction="column" />
    </ScrollView>
  );
}

const styles = themed(() => StyleSheet.create({
  centered: { alignSelf: 'center', margin: 20 },
  customField: { gap: 4, marginTop: 6, marginBottom: 14 },
  customFieldLabel: { fontSize: 14, fontWeight: '500', color: theme.muted },
  error: { color: theme.danger, padding: 8, fontSize: 14 },
  text: { fontSize: 14, color: theme.ink, flexShrink: 1 },
  heading: { fontWeight: '700', color: theme.ink, paddingTop: 8, paddingBottom: 8 },
  separator: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border, width: '100%', marginVertical: 8 },
  unknown: { fontSize: 12, color: theme.faint, fontStyle: 'italic' },
  image: { width: '100%', height: 200, borderRadius: theme.radiusSm, backgroundColor: theme.background },
  imageRound: { width: 112, height: 112, borderRadius: 56, alignSelf: 'center', backgroundColor: theme.background },
  imagePhoto: { width: '100%', aspectRatio: 4 / 3, borderRadius: theme.radiusSm, backgroundColor: theme.background },
  wireButton: { alignSelf: 'flex-start' },
}));


type Dict = Record<string, unknown>;

/** The fields of a FormLayout (its FormRows flattened) when every one is a property cell, else null. */
function propertyCellsOf(layout: unknown): Dict[] | null {
  const kids = (c: unknown): Dict[] => (((c as Dict)?.['children'] as Dict[] | undefined) ?? []).filter(Boolean);
  const cells: Dict[] = [];
  for (const child of kids(layout)) {
    const meta = (child['metadata'] ?? {}) as Dict;
    if (meta['type'] === 'FormRow') cells.push(...kids(child));
    else cells.push(child);
  }
  const all = cells.length > 0 && cells.every((c) => {
    const m = (c['metadata'] ?? {}) as Dict;
    return m['type'] === 'FormField' && m['propertyCell'] === true;
  });
  return all ? cells : null;
}

/** Property cells in rows: four on a tablet, two on a phone (< 600dp), one when very narrow. */
function PropertyCells({ cells, declared, render }: { cells: Dict[]; declared: number; render: (c: unknown) => React.ReactNode }) {
  const { width } = useWindowDimensions();
  const columns = propertyCellColumns(width, declared);
  return (
    <View style={propertyCellStyles.grid}>
      {cells.map((c, i) => (
        <View key={i} style={{ width: `${100 / columns}%`, paddingRight: 12 }}>{render(c)}</View>
      ))}
    </View>
  );
}

const propertyCellStyles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 },
});
