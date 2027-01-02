import { html, LitElement, nothing, TemplateResult } from "lit";
import { buttonId } from "@infra/ui/renderers/nodeIdStamp.ts";
import ClientSideComponent from "@mateu/shared/apiClients/dtos/ClientSideComponent";
import Element from "@mateu/shared/apiClients/dtos/componentmetadata/Element";
import { ComponentMetadataType, SwitchRenderedType } from "@mateu/shared/apiClients/dtos/ComponentMetadataType";
import {
    renderAccordionLayout,
    renderBoardLayout,
    renderBoardLayoutItem,
    renderBoardLayoutRow,
    renderContainer,
    renderFormLayout,
    renderFullWidth,
    renderHorizontalLayout,
    renderMasterDetailLayout,
    renderScroller,
    renderSplitLayout,
    renderTabLayout,
    renderVerticalLayout
} from "@infra/ui/renderers/renderLayouts";
import {renderAvatar, renderAvatarGroup} from "@infra/ui/renderers/avatarRenderer";
import { renderVirtualList } from "@infra/ui/renderers/virtualRenderer";
import { renderNeutralTable, gridRows } from "@infra/ui/renderers/neutralTableRenderer.ts";
import { isConversation, isMessageBox, renderConversation, renderMessageBox } from "@infra/ui/renderers/conversationRenderer";
import { renderMessageList } from "@infra/ui/renderers/messageListRenderer";
import { renderContextMenu, renderMenuBar } from "@infra/ui/renderers/menuRenderer";
import { customFieldRenderer } from "@infra/ui/renderers/customFieldRenderer";
import type MessageInput from "@mateu/shared/apiClients/dtos/componentmetadata/MessageInput";
import type MessageList from "@mateu/shared/apiClients/dtos/componentmetadata/MessageList";
import { renderMessageInput } from "@infra/ui/renderers/messageInputRenderer";
import { renderTooltip } from "@infra/ui/renderers/tooltipRenderer";
import { renderComponent } from "@infra/ui/renderers/renderComponent.ts";
import { renderElement } from "@infra/ui/renderers/elementRenderer";
import { renderText } from "@infra/ui/renderers/textRenderer";
import { renderBadge } from "@infra/ui/renderers/badgeRenderer";
import { renderAnchor } from "@infra/ui/renderers/anchorRenderer";
import { renderButton } from "@infra/ui/renderers/buttonRenderer";
import { renderCard } from "@infra/ui/renderers/cardRenderer";
import { renderChart } from "@infra/ui/renderers/chartRenderer";
import { renderIcon } from "@infra/ui/renderers/iconRenderer";
import { renderConfirmDialog } from "@infra/ui/renderers/confirmDialogRenderer";
import { renderCookieConsent } from "@infra/ui/renderers/cookieConsentRenderer";
import { renderDetails } from "@infra/ui/renderers/detailsRenderer";
import { renderDialog } from "@infra/ui/renderers/dialogRenderer";
import { renderDrawer } from "@infra/ui/renderers/drawerRenderer";
import { renderMicroFrontend } from "@infra/ui/renderers/microFrontendRenderer";
import { renderMarkdown } from "@infra/ui/renderers/markdownRenderer";
import { renderCode } from "@infra/ui/renderers/codeRenderer.ts";
import { renderNotification } from "@infra/ui/renderers/notificationrenderer";
import { renderProgressBar } from "@infra/ui/renderers/progressBarRenderer";
import { renderPopover } from "@infra/ui/renderers/popoverRenderer";
import { renderMap } from "@infra/ui/renderers/mapRenderer";
import { renderImage } from "@infra/ui/renderers/imageRenderer";
import { withInterpolatedTexts } from "@infra/ui/renderers/componentTexts";
import { renderBreadcrumbs } from "@infra/ui/renderers/breadcrumbsRenderer";
import { renderCarouselLayout } from "@infra/ui/renderers/carouselRenderer";
import { renderDirectory } from "@infra/ui/renderers/directoryRenderer";
import Form from "@mateu/shared/apiClients/dtos/componentmetadata/Form.ts";
import { ComponentType } from "@mateu/shared/apiClients/dtos/ComponentType.ts";
import ComponentMetadata from "@mateu/shared/apiClients/dtos/ComponentMetadata.ts";
import Button from "@mateu/shared/apiClients/dtos/componentmetadata/Button.ts";
import { renderDiv } from "@infra/ui/renderers/divRenderer.ts";
import { nanoid } from "nanoid";
import { renderFormSection } from "@infra/ui/renderers/formSectionRenderer.ts";
import { renderFormSubSection } from "@infra/ui/renderers/formSubSectionRenderer.ts";
import { renderNeutralField } from "@infra/ui/renderers/neutralFieldRenderer.ts";
import FormField from "@mateu/shared/apiClients/dtos/componentmetadata/FormField.ts";
import { renderPage, renderPageFabs } from "@infra/ui/renderers/pageRenderer.ts";
import { renderCrud } from "@infra/ui/renderers/crudRenderer.ts";
import {renderBpmn} from "@infra/ui/renderers/bpmnRenderer.ts";
import {renderChat} from "@infra/ui/renderers/chatRenderer.ts";
import {renderWorkflow} from "@infra/ui/renderers/workflowRenderer.ts";
import {renderFormEditor} from "@infra/ui/renderers/formEditorRenderer.ts";
import { ComponentState, ComponentData } from "@infra/ui/renderers/types.ts";
import {
    renderDashboardLayout,
    renderDashboardPanel,
    renderMetricCard,
    renderScoreboard
} from "@infra/ui/renderers/dashboardRenderer.ts";
import { renderFoldoutLayout } from "@infra/ui/renderers/foldoutRenderer.ts";
import { renderResponsiveGrid } from "@infra/ui/renderers/responsiveGridRenderer.ts";
import { renderContentLayout } from "@infra/ui/renderers/contentLayoutRenderer.ts";
import { renderHeroSection } from "@infra/ui/renderers/heroRenderer.ts";
import { renderEmptyState, renderSkeleton } from "@infra/ui/renderers/emptyStateRenderer.ts";
import { renderGantt } from "@infra/ui/renderers/ganttRenderer.ts";
import { renderPlanningBoard } from "@infra/ui/renderers/planningBoardRenderer.ts";
import { renderKanban } from "@infra/ui/renderers/kanbanRenderer.ts";
import { renderTimeline } from "@infra/ui/renderers/timelineRenderer.ts";
import { renderProgressSteps } from "@infra/ui/renderers/progressStepsRenderer.ts";
import { renderStat } from "@infra/ui/renderers/statRenderer.ts";
import { renderCalendar } from "@infra/ui/renderers/calendarRenderer.ts";
import { renderPricingTable } from "@infra/ui/renderers/pricingTableRenderer.ts";
import { renderOrgChart } from "@infra/ui/renderers/orgChartRenderer.ts";
import { renderHeatmap } from "@infra/ui/renderers/heatmapRenderer.ts";
import { renderFunnel } from "@infra/ui/renderers/funnelRenderer.ts";
import { renderTrendChart } from "@infra/ui/renderers/trendChartRenderer.ts";
import { renderFeatureGrid } from "@infra/ui/renderers/featureGridRenderer.ts";
import { renderTestimonials } from "@infra/ui/renderers/testimonialsRenderer.ts";
import { renderFaq } from "@infra/ui/renderers/faqRenderer.ts";
import { renderCalloutCard } from "@infra/ui/renderers/calloutCardRenderer.ts";
import { renderCommentThread } from "@infra/ui/renderers/commentThreadRenderer.ts";
import { renderFileList } from "@infra/ui/renderers/fileListRenderer.ts";
import { renderChecklist } from "@infra/ui/renderers/checklistRenderer.ts";
import { renderComparisonCard } from "@infra/ui/renderers/comparisonCardRenderer.ts";
import { renderEntityHeader } from "@infra/ui/renderers/entityHeaderRenderer.ts";
import { renderMeter } from "@infra/ui/renderers/meterRenderer.ts";
import { renderTaskProgress } from "@infra/ui/renderers/taskProgressRenderer.ts";
import { renderStatusList } from "@infra/ui/renderers/statusListRenderer.ts";
import { renderBulletedList } from "@infra/ui/renderers/bulletedListRenderer.ts";
import { renderActionPanel } from "@infra/ui/renderers/actionPanelRenderer.ts";
import { renderRecordMerge } from "@infra/ui/renderers/recordMergeRenderer.ts";
import { renderMatrixGrid } from "@infra/ui/renderers/matrixGridRenderer.ts";
import { renderDropZone } from "@infra/ui/renderers/dropZoneRenderer.ts";
import { renderSeparator } from "@infra/ui/renderers/separatorRenderer.ts";
import { renderCustomComponent } from "@infra/ui/renderers/customComponentRenderer.ts";
import { renderNotice } from "@infra/ui/renderers/noticeRenderer.ts";
import { renderTaskQueue } from "@infra/ui/renderers/taskQueueRenderer.ts";
import { renderResourceGrid } from "@infra/ui/renderers/resourceGridRenderer.ts";
import { renderOfferCard } from "@infra/ui/renderers/offerCardRenderer.ts";
import { renderAddOnPicker } from "@infra/ui/renderers/addOnPickerRenderer.ts";
import { renderLedger } from "@infra/ui/renderers/ledgerRenderer.ts";
import { renderPaymentPicker } from "@infra/ui/renderers/paymentPickerRenderer.ts";
import { renderProcessMonitor } from "@infra/ui/renderers/processMonitorRenderer.ts";
import { renderNotFound } from "@infra/ui/renderers/notFoundRenderer.ts";
import { isSectionEmptied } from "@infra/ui/hiddenSection.ts";
import { ruleRequires } from "@infra/ui/ruleRequired.ts";
export const updateStyle = (component: ClientSideComponent, data: ComponentData): string => {
    let style = component.style
    if (component.id) {
        if (style && !style.endsWith(';')) {
            style += ';'
        }
        if (style == undefined) {
            style = ''
        }
        if (data[component.id + '.hidden'] == true) {
            style += 'display: none;'
        }
    }
    if (isSectionEmptied(component, data)) {
        style = (style ? style.replace(/;?\s*$/, ';') : '') + 'display: none;'
    }
    return style
}

// The disabled copy of a metadata object, reused while the rule keeps disabling it, so a re-render
// does not mint a new object every time.
const disabledCopies = new WeakMap<object, ComponentMetadata>()

/**
 * The metadata a renderer gets: the client-side rules' `<id>.disabled` applied to a button/field.
 * Returns the ORIGINAL object whenever nothing changes — renderers keep bookkeeping keyed by its
 * identity (a ConfirmDialog remembers it was answered in a WeakSet of its metadata) and a copy per
 * render made them forget it on the next re-render.
 */
export const updateMedata = (component: ClientSideComponent, data: ComponentData): ComponentMetadata | undefined => {
    const metadata = component.metadata as ComponentMetadata | undefined
    if (!component.id || !metadata) return metadata
    const disablable = metadata.type == ComponentMetadataType.Button || metadata.type == ComponentMetadataType.FormField
    if (!disablable) return metadata
    const disable = data?.[component.id + '.disabled'] == true && !(metadata as Button | FormField).disabled
    // the `required` rule: by the component id or the field id the rule names
    const require = metadata.type == ComponentMetadataType.FormField
        && !(metadata as FormField).required
        && (ruleRequires(data, component.id) || ruleRequires(data, (metadata as FormField).fieldId))
    if (!disable && !require) return metadata
    const cache = disable && require ? disabledRequiredCopies : disable ? disabledCopies : requiredCopies
    let copy = cache.get(metadata)
    if (!copy) {
        copy = { ...metadata, ...(disable ? { disabled: true } : {}), ...(require ? { required: true } : {}) } as ComponentMetadata
        cache.set(metadata, copy)
    }
    return copy
}

const requiredCopies = new WeakMap<object, ComponentMetadata>()
const disabledRequiredCopies = new WeakMap<object, ComponentMetadata>()

// The resolved copy handed out for a component, reused while its style and metadata resolve the same.
const resolvedCopies = new WeakMap<ClientSideComponent, ClientSideComponent>()

/**
 * The component a renderer gets: the rules' `<id>.hidden` style and `<id>.disabled` metadata
 * applied. The SAME object on every render while they resolve the same — an element bound with
 * `.component` (mateu-app) treats a new object as a new component from the server: a copy per render
 * made the app shell drop the menu entry the user had picked and reload its home in the content
 * area, which painted the previous screen for a moment on the way to the next one.
 */
export const resolvedComponent = (component: ClientSideComponent, data: ComponentData): ClientSideComponent => {
    const style = updateStyle(component, data)
    const metadata = updateMedata(component, data)
    const last = resolvedCopies.get(component)
    // every other member too: the component is written in place at times (renderComponentInSlot
    // sets its slot, a fragment replaces its children)
    if (last && last.style === style && last.metadata === metadata
        && Object.keys(component).every(key => key === 'style' || key === 'metadata'
            || (last as unknown as Record<string, unknown>)[key] === (component as unknown as Record<string, unknown>)[key])) {
        return last
    }
    const copy = { ...component, style, metadata } as ClientSideComponent
    resolvedCopies.set(component, copy)
    return copy
}

// Everything a per-type renderer might need. Each renderer in the dispatch table below picks the
// arguments it actually uses; the table replaces what used to be a ~60-branch if/else chain.
type RenderContext = {
    container: LitElement
    component: ClientSideComponent
    baseUrl: string | undefined
    state: ComponentState
    data: ComponentData
    appState: ComponentState
    appData: ComponentData
    labelAlreadyRendered: boolean | undefined
}

// A renderer that takes the full (container, component, baseUrl, state, data, appState, appData)
// signature — the common case. Adapts it to a RenderContext consumer so it can live in the table.
const full =
    (fn: (container: LitElement, component: ClientSideComponent, baseUrl: string | undefined,
          state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => TemplateResult) =>
        (c: RenderContext) => fn(c.container, c.component, c.baseUrl, c.state, c.data, c.appState, c.appData)

// Maps a component metadata type to the function that renders it. Built once at module load.
// EXHAUSTIVE: every wire type but those drawn by their parent and the deprecated ones must be here
// (a missing one is a compile error; the dispatch test checks the same against wire-schema.json).
export const RENDERERS: Record<SwitchRenderedType, (c: RenderContext) => TemplateResult> = {
    [ComponentMetadataType.Bpmn]: ({ component }) => renderBpmn(component),
    [ComponentMetadataType.Workflow]: ({ component }) => renderWorkflow(component),
    [ComponentMetadataType.FormEditor]: ({ component }) => renderFormEditor(component),
    [ComponentMetadataType.Page]: full(renderPage),
    [ComponentMetadataType.Div]: full(renderDiv),
    [ComponentMetadataType.Directory]: ({ component, baseUrl, state, data }) => renderDirectory(component, baseUrl, state, data),
    [ComponentMetadataType.FormLayout]: full(renderFormLayout),
    [ComponentMetadataType.HorizontalLayout]: full(renderHorizontalLayout),
    [ComponentMetadataType.VerticalLayout]: full(renderVerticalLayout),
    [ComponentMetadataType.SplitLayout]: full(renderSplitLayout),
    [ComponentMetadataType.MasterDetailLayout]: full(renderMasterDetailLayout),
    [ComponentMetadataType.TabLayout]: full(renderTabLayout),
    [ComponentMetadataType.AccordionLayout]: full(renderAccordionLayout),
    [ComponentMetadataType.BoardLayout]: full(renderBoardLayout),
    [ComponentMetadataType.BoardLayoutRow]: full(renderBoardLayoutRow),
    [ComponentMetadataType.BoardLayoutItem]: full(renderBoardLayoutItem),
    [ComponentMetadataType.Scroller]: full(renderScroller),
    [ComponentMetadataType.FullWidth]: full(renderFullWidth),
    [ComponentMetadataType.Container]: full(renderContainer),
    [ComponentMetadataType.Form]: ({ container, component, baseUrl, state, data, appState, appData }) => {
        const metadata = component.metadata as Form
        return html`<mateu-form
            id="${component.id}"
        baseUrl="${baseUrl}"
            .component="${component}"
            .values="${state}"
            .state="${state}"
            .data="${data}"
            .appState="${appState}"
            .appdata="${appData}"
            style="${component.style}"
            class="${component.cssClasses}"
            slot="${component.slot??nothing}"
            >
                ${component.children?.map(child => renderComponent(container, child, baseUrl, state, data, appState, appData))}
            ${metadata?.buttons?.map(button => html`
               ${renderComponent(container, {
            id: buttonId(button),
            metadata: button,
            type: ComponentType.ClientSide,
               slot: 'buttons'
        } as unknown as ClientSideComponent, undefined, state, data, appState, appData)}
`)}
            ${renderPageFabs(container, metadata?.fabs)}
            </mateu-form>`
    },
    [ComponentMetadataType.Table]: ({ component, state, data }) =>
        renderNeutralTable(component, ((component.id ? data?.[component.id] : undefined)?.page?.content ?? gridRows(component, state))),
    [ComponentMetadataType.Crud]: full(renderCrud),
    [ComponentMetadataType.App]: ({ container, component, baseUrl, state, data, appState, appData }) => html`
            <mateu-app
                        id="${component.id}"
                        baseUrl="${baseUrl}"
                        .component="${component}"
                        .state="${state}"
                        .data="${data}"
                        style="${component.style}"
                        class="${component.cssClasses}"
                        .appState="${appState}"
                        .appData="${appData}"
            >
             ${component.children?.map(child => renderComponent(container, child, baseUrl, state, data, appState, appData))}
         </mateu-app>`,
    [ComponentMetadataType.Element]: ({ container, component, state, data, appState, appData }) =>
        renderElement(container, component.metadata as Element, component, state, data, appState, appData),
    [ComponentMetadataType.FormField]: ({ component, state }) => renderNeutralField(component, state),
    [ComponentMetadataType.Text]: ({ component, state, data, appState, appData }) => renderText(component, state, data, appState, appData),
    [ComponentMetadataType.Avatar]: ({ component, state, data }) => renderAvatar(component, state, data),
    [ComponentMetadataType.Chat]: ({ component, state, data }) => renderChat(component, state, data),
    [ComponentMetadataType.AvatarGroup]: ({ component }) => renderAvatarGroup(component),
    [ComponentMetadataType.Badge]: ({ component, state, data }) => renderBadge(component, state, data),
    [ComponentMetadataType.Breadcrumbs]: ({ component }) => renderBreadcrumbs(component),
    [ComponentMetadataType.Anchor]: ({ component, state, data }) => renderAnchor(component, state, data),
    [ComponentMetadataType.Button]: ({ component, state, data }) => renderButton(component, state, data),
    [ComponentMetadataType.Card]: full(renderCard),
    [ComponentMetadataType.Chart]: ({ component }) => renderChart(component),
    [ComponentMetadataType.Icon]: ({ component }) => renderIcon(component),
    [ComponentMetadataType.ConfirmDialog]: full(renderConfirmDialog),
    [ComponentMetadataType.ContextMenu]: full(renderContextMenu),
    [ComponentMetadataType.CookieConsent]: ({ component }) => renderCookieConsent(component),
    [ComponentMetadataType.Details]: full(renderDetails),
    [ComponentMetadataType.Dialog]: ({ component, baseUrl, state, data, appState, appData }) => renderDialog(component, baseUrl, state, data, appState, appData),
    [ComponentMetadataType.Drawer]: ({ component, baseUrl, state, data, appState, appData }) => renderDrawer(component, baseUrl, state, data, appState, appData),
    [ComponentMetadataType.Image]: ({ component, state, data }) => renderImage(component, state, data),
    [ComponentMetadataType.Map]: ({ component }) => renderMap(component),
    [ComponentMetadataType.Markdown]: ({ component, state, data, appState, appData }) => renderMarkdown(component, state, data, appState, appData),
    [ComponentMetadataType.Code]: ({ container, component, baseUrl, state, data, appState, appData }) => renderCode(container, component, baseUrl, state, data, appState, appData),
    [ComponentMetadataType.MicroFrontend]: ({ component }) => renderMicroFrontend(component),
    [ComponentMetadataType.Notification]: ({ component }) => renderNotification(component),
    [ComponentMetadataType.ProgressBar]: ({ component, state }) => renderProgressBar(component, state),
    [ComponentMetadataType.Popover]: full(renderPopover),
    [ComponentMetadataType.CarouselLayout]: full(renderCarouselLayout),
    [ComponentMetadataType.Tooltip]: full(renderTooltip),
    [ComponentMetadataType.MessageInput]: ({ component }) => isMessageBox(component.metadata as MessageInput) ? renderMessageBox(component) : renderMessageInput(component),
    [ComponentMetadataType.MessageList]: ({ container, component, baseUrl, state, data, appState, appData }) => isConversation(component.metadata as MessageList)
        ? renderConversation(container, component, baseUrl, state, data, appState, appData) : renderMessageList(component),
    [ComponentMetadataType.CustomField]: full(customFieldRenderer),
    [ComponentMetadataType.MenuBar]: ({ container, component, baseUrl, state, data }) => renderMenuBar(container, component, baseUrl, state, data),
    [ComponentMetadataType.Grid]: ({ component, state }) => renderNeutralTable(component, gridRows(component, state)),
    [ComponentMetadataType.VirtualList]: full(renderVirtualList),
    [ComponentMetadataType.FormSection]: full(renderFormSection),
    [ComponentMetadataType.FormSubSection]: full(renderFormSubSection),
    [ComponentMetadataType.MetricCard]: ({ component, state, data }) => renderMetricCard(component, state, data),
    [ComponentMetadataType.Scoreboard]: full(renderScoreboard),
    [ComponentMetadataType.DashboardPanel]: full(renderDashboardPanel),
    [ComponentMetadataType.DashboardLayout]: full(renderDashboardLayout),
    [ComponentMetadataType.ResponsiveGrid]: full(renderResponsiveGrid),
    [ComponentMetadataType.FoldoutLayout]: full(renderFoldoutLayout),
    [ComponentMetadataType.ContentLayout]: full(renderContentLayout),
    [ComponentMetadataType.HeroSection]: full(renderHeroSection),
    [ComponentMetadataType.EmptyState]: ({ component }) => renderEmptyState(component),
    [ComponentMetadataType.Skeleton]: ({ component }) => renderSkeleton(component),
    [ComponentMetadataType.Gantt]: ({ component }) => renderGantt(component),
    [ComponentMetadataType.PlanningBoard]: ({ component }) => renderPlanningBoard(component),
    [ComponentMetadataType.Kanban]: ({ component, state, data }) => renderKanban(component, state, data),
    [ComponentMetadataType.Timeline]: ({ component }) => renderTimeline(component),
    [ComponentMetadataType.ProgressSteps]: ({ component }) => renderProgressSteps(component),
    [ComponentMetadataType.Stat]: ({ component, state, data }) => renderStat(component, state, data),
    [ComponentMetadataType.Calendar]: ({ component }) => renderCalendar(component),
    [ComponentMetadataType.PricingTable]: ({ component }) => renderPricingTable(component),
    [ComponentMetadataType.OrgChart]: ({ component }) => renderOrgChart(component),
    [ComponentMetadataType.Heatmap]: ({ component }) => renderHeatmap(component),
    [ComponentMetadataType.Funnel]: ({ component }) => renderFunnel(component),
    [ComponentMetadataType.TrendChart]: ({ component }) => renderTrendChart(component),
    [ComponentMetadataType.FeatureGrid]: ({ component }) => renderFeatureGrid(component),
    [ComponentMetadataType.Testimonials]: ({ component }) => renderTestimonials(component),
    [ComponentMetadataType.Faq]: ({ component }) => renderFaq(component),
    [ComponentMetadataType.CalloutCard]: ({ component }) => renderCalloutCard(component),
    [ComponentMetadataType.CommentThread]: ({ component }) => renderCommentThread(component),
    [ComponentMetadataType.FileList]: ({ component }) => renderFileList(component),
    [ComponentMetadataType.Checklist]: ({ component }) => renderChecklist(component),
    [ComponentMetadataType.ComparisonCard]: ({ component }) => renderComparisonCard(component),
    [ComponentMetadataType.EntityHeader]: ({ component, state, data }) => renderEntityHeader(component, state, data),
    [ComponentMetadataType.Meter]: ({ component }) => renderMeter(component),
    [ComponentMetadataType.TaskProgress]: ({ component }) => renderTaskProgress(component),
    [ComponentMetadataType.StatusList]: ({ component }) => renderStatusList(component),
    [ComponentMetadataType.BulletedList]: ({ component }) => renderBulletedList(component),
    [ComponentMetadataType.ActionPanel]: ({ component }) => renderActionPanel(component),
    [ComponentMetadataType.RecordMerge]: ({ component }) => renderRecordMerge(component),
    [ComponentMetadataType.MatrixGrid]: ({ component, state }) => renderMatrixGrid(component, state),
    [ComponentMetadataType.DropZone]: full(renderDropZone),
    [ComponentMetadataType.Separator]: ({ component }) => renderSeparator(component),
    [ComponentMetadataType.CustomComponent]: full(renderCustomComponent),
    [ComponentMetadataType.Notice]: full(renderNotice),
    [ComponentMetadataType.TaskQueue]: ({ component }) => renderTaskQueue(component),
    [ComponentMetadataType.ResourceGrid]: ({ component }) => renderResourceGrid(component),
    [ComponentMetadataType.OfferCard]: ({ component }) => renderOfferCard(component),
    [ComponentMetadataType.AddOnPicker]: ({ component }) => renderAddOnPicker(component),
    [ComponentMetadataType.Ledger]: ({ component }) => renderLedger(component),
    [ComponentMetadataType.PaymentPicker]: ({ component }) => renderPaymentPicker(component),
    [ComponentMetadataType.ProcessMonitor]: ({ component }) => renderProcessMonitor(component),
    [ComponentMetadataType.NotFound]: ({ component }) => renderNotFound(component),
}

export const renderClientSideComponent = (container: LitElement, component: ClientSideComponent | undefined, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData, labelAlreadyRendered: boolean | undefined): TemplateResult => {
    if (!component?.metadata) {
        // A raw metadata object arrived instead of a ClientSideComponent — wrap it and retry once.
        if (component == undefined) {
            console.warn('No metadata for component', component)
            return html`<p>No metadata for component</p>` // i18n-ok: a developer diagnostic
        }
        return renderClientSideComponent(container, {
            id: nanoid(),
            metadata: component,
            type: ComponentType.ClientSide
        } as unknown as ClientSideComponent, baseUrl, state, data, appState, appData, labelAlreadyRendered)
    }

    const type = component.metadata.type
    const resolved = withInterpolatedTexts(resolvedComponent(component, data), state, data, appState, appData)

    const renderer = (RENDERERS as Partial<Record<string, (c: RenderContext) => TemplateResult>>)[type]
    if (renderer) {
        return renderer({ container, component: resolved, baseUrl, state, data, appState, appData, labelAlreadyRendered })
    }
    return html`<p ${resolved?.slot??nothing}>Unknown metadata type ${type} for component ${resolved?.id}</p>`
}
