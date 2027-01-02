import './guidedStepNav'
import { tabBadgeOf } from '@infra/ui/headerTones.ts'
import Component from "@mateu/shared/apiClients/dtos/Component";
import { justifyContentOf } from "@infra/ui/layout/justifyContent.ts";
import FormLayout from "@mateu/shared/apiClients/dtos/componentmetadata/FormLayout";
import {html, LitElement, nothing, TemplateResult} from "lit";
import { nodeIdAttr } from "@infra/ui/renderers/nodeIdStamp.ts";
import Tab from "@mateu/shared/apiClients/dtos/componentmetadata/Tab";
import AccordionPanel from "@mateu/shared/apiClients/dtos/componentmetadata/AccordionPanel";
import ClientSideComponent from "@mateu/shared/apiClients/dtos/ClientSideComponent";
import {renderComponent} from "@infra/ui/renderers/renderComponent.ts";
import { FULL_WIDTH_STYLE, foldingSplit, splitMasterStyle, formItemLabelOf, formItemLabelText, renderMasterDetailLayout as renderStackedMasterDetail } from "@infra/ui/renderers/renderLayouts.ts";
import MasterDetailLayout from "@mateu/shared/apiClients/dtos/componentmetadata/MasterDetailLayout";
import HorizontalLayout from "@mateu/shared/apiClients/dtos/componentmetadata/HorizontalLayout";
import VerticalLayout from "@mateu/shared/apiClients/dtos/componentmetadata/VerticalLayout";
import SplitLayout from "@mateu/shared/apiClients/dtos/componentmetadata/SplitLayout";
import AccordionLayout, {AccordionLayoutVariant} from "@mateu/shared/apiClients/dtos/componentmetadata/AccordionLayout";
import TabLayout from "@mateu/shared/apiClients/dtos/componentmetadata/TabLayout";
import {ComponentType} from "@mateu/shared/apiClients/dtos/ComponentType.ts";
import {ComponentMetadataType} from "@mateu/shared/apiClients/dtos/ComponentMetadataType.ts";
import FormField from "@mateu/shared/apiClients/dtos/componentmetadata/FormField.ts";
import {Tabs} from "@vaadin/tabs";
// Register the Vaadin layout elements this adapter renderer uses (moved out of the core).
import "@vaadin/form-layout";
import "@vaadin/horizontal-layout";
import "@vaadin/vertical-layout";
import "@vaadin/split-layout";
import "@vaadin/master-detail-layout";
import "@vaadin/tabsheet";
import "@vaadin/tabs";
import "@vaadin/accordion";
import "@vaadin/scroller";
import { ComponentState, ComponentData } from "@infra/ui/renderers/types.ts";
import "@infra/ui/mateu-adaptive-tabs.ts";
import { announceTabRoute, enclosingTabKeys, tabPathIndex, withinTabKey } from "@infra/ui/tabRoutes.ts";
import { currentTabScope, tabDomId, tabStripKey, withinTab } from "@infra/ui/tabIds.ts";
import { chromeText } from '@infra/ui/chromeTexts.ts'
import { lazyTabPanel } from '@infra/ui/lazyTabPanel.ts'
export const renderFormLayout = (container: LitElement, component: ClientSideComponent, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    const metadata = component.metadata as FormLayout

    let style = component.style;
    if (style == undefined) {
        style = '';
    }
    if (metadata.columnSpacing) {
        style += '--vaadin-form-layout-column-spacing: ' + metadata.columnSpacing + ';'
    }
    // Vertical spacing between form rows. The reflective form emits "0" by default, which glued
    // every field row to the next; fall back to a comfortable Lumo default (which @Compact shrinks
    // along with the other --lumo-space-* tokens; a look whose fields bring their own room, as Lumo's
    // do above the label, asks for less with --mateu-form-row-spacing) unless the wire asks for a real, non-zero value.
    const rowSpacing = metadata.itemRowSpacing && metadata.itemRowSpacing !== '0'
        ? metadata.itemRowSpacing
        : 'min(var(--lumo-space-m), var(--mateu-form-row-spacing, 100rem))'
    style += '--vaadin-form-layout-row-spacing: ' + rowSpacing + ';'
    if (metadata.itemLabelSpacing) {
        style += '--vaadin-form-layout-label-spacing: ' + metadata.itemLabelSpacing + ';'
    }
    if (metadata.labelsAside) {
        // Aside label column sized to the inference threshold (~20 chars): dense single-column
        // forms read as a compact label+field row (see LabelsAsideInference on the Java side).
        style += '--vaadin-form-item-label-width: 10rem;'
        if (metadata.itemLabelWidth) style += '--vaadin-form-layout-label-width: ' + metadata.itemLabelWidth + ';'
    }
    if (metadata.fullWidth) {
        style += 'width: 100%;';
    }
    // A form takes the width of the layout it sits in. Inside a vaadin-vertical-layout (whose items
    // align to flex-start) it used to size to its CONTENT, and an auto-responsive form's content is
    // its widest row — two fields side by side, ~410px — so on a 390px phone the second column was
    // cut off instead of the form dropping to one column (WCAG 1.4.10; UX review W-V-REFLOW).
    style += 'align-self: stretch; min-width: 0;'

    return html`
               <vaadin-form-layout 
                       .responsiveSteps="${metadata.responsiveSteps || stepsUpTo(metadata) || nothing}"
                       style="${style || nothing}" 
                       class="${component.cssClasses}"
                       max-columns="${metadata.maxColumns && metadata.maxColumns > 0?metadata.maxColumns:nothing}"
                       auto-responsive="${metadata.autoResponsive || nothing}"
                       column-width="${metadata.columnWidth || nothing}"
                       expand-columns="${metadata.expandColumns || nothing}"
                       expand-fields="${(metadata.expandFields || !metadata.labelsAside) || nothing}"
                       labels-aside="${metadata.labelsAside || nothing}"
                       slot="${component.slot || nothing}"
               >
                   ${component.children?.map(child => renderFormComponent(metadata, container, child, baseUrl, state, data, appState, appData))}
               </vaadin-form-layout>
            `
}

/**
 * The responsive steps of a form that declares its `maxColumns` and is not auto-responsive:
 * vaadin-form-layout reads `max-columns` only when it is, and drew two columns whatever was said.
 * One column per 20em of the component's own width beyond the first, like its default (2 at 40em
 * there too). 100 on the wire = none declared.
 */
const stepsUpTo = (form: FormLayout): { minWidth: string | number, columns: number }[] | undefined => {
    const max = form.maxColumns
    if (form.autoResponsive || !max || max <= 0 || max >= 100) return undefined
    return Array.from({ length: Math.min(max, 6) }, (_, i) => ({ minWidth: i ? `${(i + 1) * 20}em` : 0, columns: i + 1 }))
}

export const renderFormComponent = (form: FormLayout, container: LitElement, component: Component, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData): TemplateResult => {
    if (component.type == ComponentType.ClientSide && (component as ClientSideComponent).metadata?.type == ComponentMetadataType.FormRow) {
        return renderFormRow(form, container, component as ClientSideComponent, baseUrl, state, data, appState, appData)
    }
    if (component.type == ComponentType.ClientSide && (component as ClientSideComponent).metadata?.type == ComponentMetadataType.FormItem) {
        return renderFormItem(form, container, component as ClientSideComponent, baseUrl, state, data, appState, appData)
    }
    return form.labelsAside?wrapWithFormItem(container, component, baseUrl, state, data, appState, appData):renderComponent(container, component, baseUrl, state, data, appState, appData)
}

export const wrapWithFormItem = (container: LitElement, component: Component, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    if (component.type == ComponentType.ClientSide && (component as ClientSideComponent).metadata?.type == ComponentMetadataType.FormField && ((component as ClientSideComponent).metadata as FormField).label) {
        const field =  (component as ClientSideComponent).metadata as FormField
        const fieldLabel = field.label?.includes('${') ? (container as any)._evalTemplate(field.label) : field.label
        return html`
                       <vaadin-form-item data-colspan="${field.colspan}">
                           <label slot="label">${fieldLabel}</label>
                           ${renderComponent(container, component, baseUrl, state, data, appState, appData, true)}
                       </vaadin-form-item>
                   `
    }
    return renderComponent(container, component, baseUrl, state, data, appState, appData)
}


/**
 * A FormItem: the components that make up ONE field. With labels aside it is a vaadin-form-item
 * headed by its first labelled field; otherwise one form-layout cell (as wide as its widest field)
 * stacking them. It used to fall through to the generic switch: "Unknown metadata type FormItem".
 */
export const renderFormItem = (form: FormLayout, container: LitElement, item: ClientSideComponent, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    const children = item.children ?? []
    const colspan = Math.max(1, ...children.map(child => (child.type == ComponentType.ClientSide
        && (child as ClientSideComponent).metadata?.type == ComponentMetadataType.FormField
        && ((child as ClientSideComponent).metadata as FormField).colspan) || 1))
    const labelled = form.labelsAside ? formItemLabelOf(children) : undefined
    if (labelled) {
        const label = formItemLabelText(container, labelled.label)
        return html`
            <vaadin-form-item data-colspan="${colspan}" style="${item.style ?? nothing}" class="${item.cssClasses ?? nothing}">
                <label slot="label">${label}</label>
                ${children.map(child => renderComponent(container, child, baseUrl, state, data, appState, appData, child === labelled.field))}
            </vaadin-form-item>`
    }
    return html`
        <div data-colspan="${colspan}" style="display: flex; flex-direction: column; gap: var(--lumo-space-s); min-width: 0; ${item.style ?? ''}" class="${item.cssClasses ?? nothing}">
            ${children.map(child => renderComponent(container, child, baseUrl, state, data, appState, appData))}
        </div>`
}

/**
 * A FormRow keeps its fields on ONE line. vaadin-form-row is only honoured by an AUTO-RESPONSIVE
 * vaadin-form-layout; in a layout with responsive steps (a fluent/YAML FormLayout with maxColumns)
 * it was ignored and its fields flowed into the columns like any other. There the row is a band
 * spanning every column whose fields share the width.
 */
export const renderFormRow = (form: FormLayout, container: LitElement, tab: ClientSideComponent, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    if (!form.autoResponsive) {
        return html`
            <div data-colspan="${form.maxColumns && form.maxColumns > 0 ? form.maxColumns : 100}"
                 style="display: flex; gap: var(--vaadin-form-layout-column-spacing, var(--lumo-space-l)); align-items: flex-start; min-width: 0;">
                ${tab.children?.map(child => html`<div style="flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; align-items: stretch;">${renderFormComponent(form, container, child, baseUrl, state, data, appState, appData)}</div>`)}
            </div>`
    }
    return html`
        <vaadin-form-row>
            ${tab.children?.map(child => renderFormComponent(form, container, child, baseUrl, state, data, appState, appData))}
        </vaadin-form-row>
            `
}

/** `style` with the wire's justification as a CSS justify-content in front (unchanged when it has none). */
const withJustifyContent = (style: string, justification: string | undefined): string => {
    const justifyContent = justifyContentOf(justification)
    if (!justifyContent) return style
    return 'justify-content: ' + justifyContent + ';' + style
}

/** A row of buttons goes on in a second line when there is no room, as the core's own rows do. */
const onlyButtons = (component: Component): boolean =>
    (component.children?.length ?? 0) > 1
    && component.children!.every(child => (child as ClientSideComponent).metadata?.type == ComponentMetadataType.Button)

export const renderHorizontalLayout = (container: LitElement, component: Component, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    const metadata = (component as ClientSideComponent).metadata as HorizontalLayout
    const theme = ''
        + (metadata.padding?' padding':'')
        + (metadata.spacing?' spacing':'')
        + (metadata.spacingVariant?' spacing-' + metadata.spacingVariant:'')
        + (metadata.wrap || onlyButtons(component)?' wrap':'')
    let style = component.style;
    if (metadata.fullWidth) {
        style = style?'width: 100%;' + style:'width: 100%;'
    } else if (justifyContentOf(metadata.justification)) {
        // in a column a row is as wide as what it holds, and there is nothing to align it in: the
        // buttons a page puts at its end stayed at its start
        style = 'align-self: stretch;' + (style ?? '')
    }
    style = withJustifyContent(style, metadata.justification)
    if (metadata.verticalAlignment) {
        style = style?'align-items: ' + metadata.verticalAlignment + ';' + style:'align-items: ' + metadata.verticalAlignment + ';'
    }
    return html`
               <vaadin-horizontal-layout 
                       style="${style}" 
                       class="${component.cssClasses}"
                       theme="${theme}"
                       slot="${component.slot??nothing}"
               >
                   ${component.children?.map(child => renderComponent(container, child, baseUrl, state, data, appState, appData))}
               </vaadin-horizontal-layout>
            `
}

export const renderVerticalLayout = (container: LitElement, component: Component, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    const metadata = (component as ClientSideComponent).metadata as VerticalLayout
    const theme = ''
        + (metadata.padding?' padding':'')
        + (metadata.spacing?' spacing':'')
        + (metadata.spacingVariant?' spacing-' + metadata.spacingVariant:'')
        + (metadata.wrap?' wrap':'')
    let style = component.style;
    if (metadata.fullWidth) {
        style = style?'width: 100%;' + style:'width: 100%;'
    }
    style = withJustifyContent(style, metadata.justification)
    if (metadata.horizontalAlignment) {
        style = style?'align-items: ' + metadata.horizontalAlignment + ';' + style:'align-items: ' + metadata.horizontalAlignment + ';'
    }

    return html`
        <vaadin-vertical-layout
                style="${style}"
                class="${component.cssClasses}"
                theme="${theme}"
                slot="${component.slot??nothing}"
        >
            ${component.children?.map(child => renderComponent(container, child, baseUrl, state, data, appState, appData))}
        </vaadin-vertical-layout>
    `
}

/*
<vaadin-split-layout style="max-height: 280px;">
  <master-content></master-content>
  <detail-content></detail-content>
</vaadin-split-layout>
 */
export const renderSplitLayout = (container: LitElement, component: Component, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    const metadata = (component as ClientSideComponent).metadata as SplitLayout
    let style = component.style;
    if (metadata.fullWidth) {
        style = style?'width: 100%;' + style:'width: 100%;'
    }
    return foldingSplit(metadata, component.slot, html`
               <vaadin-split-layout 
                       style="${style}" 
                       class="${component.cssClasses}"
                       orientation="${metadata.orientation??nothing}"
                       theme="${metadata.variant??nothing}"
                       slot="${metadata.masterLabel ? nothing : component.slot??nothing}"
               >
                   <master-content data-split-master style="${metadata.masterWidth ? splitMasterStyle(metadata) : nothing}">${renderComponent(container, component.children![0], baseUrl, state, data, appState, appData)}</master-content>
                   <detail-content data-split-detail style="${metadata.masterWidth ? 'flex: 1; min-width: 0;' : nothing}">${renderComponent(container, component.children![1], baseUrl, state, data, appState, appData)}</detail-content>
               </vaadin-split-layout>
            `)
}

export const renderMasterDetailLayout = (container: LitElement, component: Component, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    // orientation vertical: the detail BELOW the master, stacked. vaadin-master-detail-layout's
    // vertical mode sizes the master to 30em and, in a box shorter than that (a `height` style),
    // turns the detail into an overlay over a grey backdrop — so the stack is drawn as a column.
    if (((component as ClientSideComponent).metadata as MasterDetailLayout)?.orientation === 'vertical') {
        return renderStackedMasterDetail(container, component, baseUrl, state, data, appState, appData)
    }
    const staticDetail = component.children && component.children.length > 1 ? component.children[1] : null
    const dynamicDetail = data?.detailComponent ?? null
    const hasDetail = !!(data?.hasDetail) || !!staticDetail
    const detailContent = dynamicDetail ?? staticDetail
    return html`
               <vaadin-master-detail-layout ?has-detail="${hasDetail}"
                                            style="${component.style}"
                                            class="${component.cssClasses}"
                                            slot="${component.slot??nothing}">
                   <div>${renderComponent(container, component.children![0], baseUrl, state, data, appState, appData)}</div>
                   ${hasDetail && detailContent
                       ? html`<div slot="detail">${renderComponent(container, detailContent, baseUrl, state, data, appState, appData)}</div>`
                       : html`<div slot="detail" style="display: flex; align-items: center; justify-content: center; height: 100%; color: var(--lumo-secondary-text-color); font-size: var(--lumo-font-size-s);">${chromeText('selectItemForDetails')}</div>`}
               </vaadin-master-detail-layout>
            `
}

/*
<vaadin-tabs selected="4">
    <vaadin-tab>Page 1</vaadin-tab>
    <vaadin-tab>Page 2</vaadin-tab>
    <vaadin-tab>Page 3</vaadin-tab>
    <vaadin-tab>Page 4</vaadin-tab>
  </vaadin-tabs>
 */
export const renderTabLayout = (container: LitElement, component: ClientSideComponent, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    const metadata = component.metadata as TabLayout

    let style = component.style;
    if (style == undefined) {
        style = '';
    }
    if (metadata.fullWidth) {
        style += 'width: 100%;';
    }
    // A form takes the width of the layout it sits in. Inside a vaadin-vertical-layout (whose items
    // align to flex-start) it used to size to its CONTENT, and an auto-responsive form's content is
    // its widest row — two fields side by side, ~410px — so on a 390px phone the second column was
    // cut off instead of the form dropping to one column (WCAG 1.4.10; UX review W-V-REFLOW).
    style += 'align-self: stretch; min-width: 0;'

    let variant = metadata.variant
    if ('equalWidth' == variant) {
        variant = 'equal-width-tabs'
    }

    const tabs = (component.children ?? []).map(child => child as ClientSideComponent)
    // No tab at all (tabs: [], or every tab hidden): nothing to choose and nothing to show. An empty
    // vaadin-tabsheet waits for a panel that never comes — it spun its loading indicator forever.
    if (tabs.length === 0) {
        return html``
    }
    // A single visible tab is not a choice: draw its content without the strip. It keeps its route
    // key (the URL that opens it), so nothing moves when a flag shows the others again.
    if (tabs.length === 1) {
        return withinTabKey((tabs[0].metadata as Tab).routeKey, () => renderTab(container, tabs[0], baseUrl, state, data, appState, appData))
    }

    // Initial selection: the tab the URL names (its @Tab(key) after the keys of the tabs holding
    // this strip — /hotels/42/conditions/prices opens Conditions here and Prices in the strip it
    // holds), else the tab flagged active (open=true), else the first tab.
    const routeKeys = tabs.map(child => (child.metadata as Tab).routeKey)
    const ancestors = enclosingTabKeys()
    const routedIndex = typeof window !== 'undefined' ? tabPathIndex(window.location.pathname, ancestors, routeKeys) : -1
    const activeIndex = routedIndex >= 0 ? routedIndex : Math.max(
        0,
        tabs.findIndex(child => (child.metadata as Tab).active))

    const itemsChanged = (e: Event) => {
        const tabsElement = e.target as Tabs & { __mateuTabsSettled?: boolean }
        tabsElement.__mateuTabsSettled = false
        tabsElement.selected = activeIndex
        // the selection set while the strip renders is not the user choosing a tab
        setTimeout(() => { tabsElement.__mateuTabsSettled = true })
    }

    // Selecting a tab with a route key pushes its URL (a history entry: back/forward walk the tabs).
    const selectedChanged = routeKeys.some(key => !!key)
        ? (e: CustomEvent) => {
            const tabsElement = e.target as Tabs & { __mateuTabsSettled?: boolean }
            if (!tabsElement.__mateuTabsSettled) return
            const index = e.detail?.value
            if (typeof index === 'number' && index >= 0) announceTabRoute(tabsElement, routeKeys, index, ancestors)
        }
        : undefined

    // Tab ids come from the strip (scoped by the tab it lives in) and the index — never from the
    // label: nested strips sharing a label («General») collided, and the tabsheet links panels by id.
    const stripKey = tabStripKey(component.id, currentTabScope())
    const tabIds = (component.children ?? []).map((_, index) => tabDomId(stripKey, index))

    if (metadata.adaptable) {
        // adaptable=true: the backend allows swapping the concrete widget as long as disclosure
        // semantics are preserved — wrap in mateu-adaptive-tabs, which degrades the tab strip to a
        // vertical accordion on narrow containers. The tab strip stays in the light DOM so
        // 'vaadin-tab[data-shortcut]' keyboard-shortcut lookups keep working in tabs mode.
        const labels = (component.children ?? []).map(child => {
            const rawLabel = ((child as ClientSideComponent).metadata as Tab).label
            return rawLabel?.includes('${') ? (container as any)._evalTemplate(rawLabel) : rawLabel
        })
        return html`
            <mateu-adaptive-tabs
                    .tabLabels="${labels.map((label, index) => [label, tabBadgeOf((component.children![index] as ClientSideComponent).metadata as Tab).text].filter(Boolean).join('  '))}"
                    style="${style}"
                    class="${component.cssClasses}"
                    slot="${component.slot??nothing}"
            >
                <vaadin-tabs slot="tabs"
                             theme="${variant??nothing}"
                             orientation="${metadata.orientation??nothing}"
                             @items-changed=${itemsChanged}
                             @selected-changed=${selectedChanged ?? nothing}
                >
                    ${component.children?.map(child => child as ClientSideComponent).map((child, index) => {
                        const shortcut = (child.metadata as Tab).shortcut
                        return html`
                        <vaadin-tab id="${tabIds[index]}"
                                    data-node-id="${nodeIdAttr(child)}"
                                    style="${child.style}"
                                    class="${child.cssClasses}"
                                    data-shortcut="${shortcut ?? nothing}"
                        >${labels[index]}${tabBadge(child)}</vaadin-tab>`
                    })}
                </vaadin-tabs>

                ${component.children?.map((child, index) => html`
                    <div slot="panel-${index}" data-node-id="${nodeIdAttr(child)}" style="padding: var(--lumo-space-m) 0; align-self: stretch; min-width: 0;">
                        ${withinTab(tabIds[index], () => withinTabKey(routeKeys[index], () => lazyTabPanel(((child as ClientSideComponent).metadata as Tab).lazy, () => (child as ClientSideComponent).children?.map(grandChild => renderComponent(container, grandChild, baseUrl, state, data, appState, appData)))))}
                    </div>`)}
            </mateu-adaptive-tabs>
                `
    }

    // a guided process goes on from the foot of its step too, not only from the strip above it
    const stepNav = component.id === 'guided-process' ? html`<mateu-step-nav></mateu-step-nav>` : nothing

    return html`
        <vaadin-tabsheet
                theme="${variant??nothing}"
                style="${style}"
                slot="${component.slot??nothing}"
        >
            <vaadin-tabs slot="tabs"
                         style="${style}"
                         class="${component.cssClasses}"
                         orientation="${metadata.orientation??nothing}"
                         @items-changed=${itemsChanged}
                         @selected-changed=${selectedChanged ?? nothing}
            >
                ${component.children?.map(child => child as ClientSideComponent).map((child, index) => {
                    const rawLabel = (child.metadata as Tab).label
                    const label = rawLabel?.includes('${') ? (container as any)._evalTemplate(rawLabel) : rawLabel
                    const shortcut = (child.metadata as Tab).shortcut
                    return html`
                    <vaadin-tab id="${tabIds[index]}"
                                data-node-id="${nodeIdAttr(child)}"
                                style="${child.style}"
                                class="${child.cssClasses}"
                                data-shortcut="${shortcut ?? nothing}"
                    >${label}${tabBadge(child)}</vaadin-tab>`
                })}
            </vaadin-tabs>

            ${component.children?.map((child, index) => withinTab(tabIds[index], () => withinTabKey(routeKeys[index], () => renderTab(container, child as ClientSideComponent, baseUrl, state, data, appState, appData, tabIds[index]))))}
        </vaadin-tabsheet>${stepNav}
            `
}

const BADGE_THEME = { info: '', success: 'success', warning: 'warning', danger: 'error' }

/** The count an eager @Subresource tab carries ("Subnets 12"), in the tone its page gives the tab. */
const tabBadge = (tab: ClientSideComponent) => {
    const { text, tone } = tabBadgeOf(tab.metadata as Tab)
    return text ? html` <span theme="badge pill small ${tone ? BADGE_THEME[tone] : 'contrast'}" style="margin-inline-start: .35em;">${text}</span>` : nothing
}

export const renderTab = (container: LitElement, tab: ClientSideComponent, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData, tabId?: string) => {
    // tabId: the id of its vaadin-tab (see renderTabLayout); a Tab rendered on its own keeps the label
    const rawLabel = (tab.metadata as Tab).label
    const label = rawLabel?.includes('${') ? (container as any)._evalTemplate(rawLabel) : rawLabel
    return html`
        <div tab="${tabId ?? label}" data-node-id="${nodeIdAttr(tab)}" style="padding: var(--lumo-space-m) 0; align-self: stretch; min-width: 0;">
                   ${lazyTabPanel((tab.metadata as Tab).lazy, () => tab.children?.map(child => renderComponent(container, child, baseUrl, state, data, appState, appData)))}
               </div>
            `
}


/*
<vaadin-accordion>
  <vaadin-accordion-panel>
    <vaadin-accordion-heading slot="summary">Panel 1</vaadin-accordion-heading>
    <div>This panel is opened, so the text is visible by default.</div>
  </vaadin-accordion-panel>
  <vaadin-accordion-panel>
    <vaadin-accordion-heading slot="summary">Panel 2</vaadin-accordion-heading>
    <div>After opening this panel, the first one becomes closed.</div>
  </vaadin-accordion-panel>
</vaadin-accordion>
 */
export const renderAccordionLayout = (container: LitElement, component: Component, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    const metadata = (component as ClientSideComponent).metadata as AccordionLayout
    let style = component.style;
    if (metadata.fullWidth) {
        style = style?'width: 100%;' + style:'width: 100%;'
    }
    // The panel the wire marks active is the open one; with none marked, every panel starts
    // closed — what AccordionPanel.active=false says, and what a folded "More options" panel
    // (layout inference) means. vaadin-accordion's own default opens the first one.
    let opened: number | null = null;
    if (component.children) {
        for (let i = 0; i < component.children.length; i++) {
            if (((component.children[i] as ClientSideComponent).metadata as any)?.active) {
                opened = i;
                break;
            }
        }
    }
    return html`
               <vaadin-accordion
                       style="align-self: stretch; min-width: 0; ${component.style ?? ''}"
                       class="${component.cssClasses}"
                       .opened=${opened}
                       slot="${component.slot??nothing}"
               >
                   ${component.children?.map(child => renderAccordionPanel(container, child as ClientSideComponent, baseUrl, state, data, appState, appData, metadata.variant))}
               </vaadin-accordion>
            `
}

export const renderAccordionPanel = (container: LitElement, panel: ClientSideComponent, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData, variant: AccordionLayoutVariant | undefined) => {
    const metadata = panel.metadata as AccordionPanel
    const label = metadata.label?.includes('${') ? (container as any)._evalTemplate(metadata.label) : metadata.label
    return html`
        <vaadin-accordion-panel data-node-id="${nodeIdAttr(panel)}" style="${panel.style}"
                                class="${panel.cssClasses}"
                                theme="${variant??nothing}"
                                ?opened="${metadata.active}"
                                ?disabled="${metadata.disabled}">
            <vaadin-accordion-heading slot="summary">${label}</vaadin-accordion-heading>
            ${panel.children?.map(child => renderComponent(container, child, baseUrl, state, data, appState, appData))}
        </vaadin-accordion-panel>
            `
}

export const renderScroller = (container: LitElement, component: Component, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    return html`
               <vaadin-scroller style="${component.style}" 
                                class="${component.cssClasses}"
                                slot="${component.slot??nothing}">
                   ${component.children?.map(child => renderComponent(container, child, baseUrl, state, data, appState, appData))}
               </vaadin-scroller>
            `
}

export const renderFullWidth = (container: LitElement, component: Component, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    return html`
               <div style="${FULL_WIDTH_STYLE} ${component.style ?? ''}"
                    class="${component.cssClasses}"
                    slot="${component.slot??nothing}">
                   ${component.children?.map(child => renderComponent(container, child, baseUrl, state, data, appState, appData))}
               </div>
            `
}

export const renderContainer = (container: LitElement, component: Component, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    return html`
               <div style="max-width: min(100%, 1200px); margin: auto; ${component.style}" 
                    class="${component.cssClasses}"
                    slot="${component.slot??nothing}">
                   ${component.children?.map(child => renderComponent(container, child, baseUrl, state, data, appState, appData))}
               </div>
            `
}

