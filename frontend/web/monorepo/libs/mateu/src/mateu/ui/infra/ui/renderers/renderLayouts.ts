import Component from "@mateu/shared/apiClients/dtos/Component";
import { justifyContentOf } from "@infra/ui/layout/justifyContent.ts";
import { domIdOf } from "@infra/ui/renderers/domId.ts";
import FormLayout from "@mateu/shared/apiClients/dtos/componentmetadata/FormLayout";
import { html, LitElement, nothing, TemplateResult } from "lit";
import { nodeIdAttr } from "@infra/ui/renderers/nodeIdStamp.ts";
import Tab from "@mateu/shared/apiClients/dtos/componentmetadata/Tab";
import AccordionPanel from "@mateu/shared/apiClients/dtos/componentmetadata/AccordionPanel";
import ClientSideComponent from "@mateu/shared/apiClients/dtos/ClientSideComponent";
import { renderComponent } from "@infra/ui/renderers/renderComponent.ts";
import HorizontalLayout from "@mateu/shared/apiClients/dtos/componentmetadata/HorizontalLayout";
import VerticalLayout from "@mateu/shared/apiClients/dtos/componentmetadata/VerticalLayout";
import SplitLayout from "@mateu/shared/apiClients/dtos/componentmetadata/SplitLayout";
import MasterDetailLayout from "@mateu/shared/apiClients/dtos/componentmetadata/MasterDetailLayout";
import AccordionLayout, { AccordionLayoutVariant } from "@mateu/shared/apiClients/dtos/componentmetadata/AccordionLayout";
import TabLayout from "@mateu/shared/apiClients/dtos/componentmetadata/TabLayout";
import BoardLayoutItem from "@mateu/shared/apiClients/dtos/componentmetadata/BoardLayout";
import { ComponentType } from "@mateu/shared/apiClients/dtos/ComponentType.ts";
import { ComponentMetadataType } from "@mateu/shared/apiClients/dtos/ComponentMetadataType.ts";
import FormField from "@mateu/shared/apiClients/dtos/componentmetadata/FormField.ts";
import { ComponentState, ComponentData } from "@infra/ui/renderers/types.ts";
import { gridCell } from "@infra/ui/renderers/gridPrimitive.ts";
import { chromeText } from '@infra/ui/chromeTexts.ts'
import { lazyTabPanel } from '@infra/ui/lazyTabPanel.ts'
import '@infra/ui/mateu-split-fold.ts'
import { SPLIT_FOLD_CSS } from '@infra/ui/mateu-split-fold.ts'

/*
 * Design-system-neutral layout renderers — flex / CSS grid / native <details>, no `@vaadin`.
 * The Vaadin adapter (apps/vaadin/renderers/renderLayouts) overrides every layout type with the
 * pixel-perfect vaadin-* components. These are the safe defaults any other
 * renderer inherits.
 */

const GAP = 'var(--lumo-space-m, 1rem)'

export const renderFormLayout = (container: LitElement, component: ClientSideComponent, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    const metadata = component.metadata as FormLayout
    const colWidth = metadata.columnWidth || '13rem'
    const cols = metadata.maxColumns && metadata.maxColumns > 0
        ? `repeat(${metadata.maxColumns}, minmax(0, 1fr))`
        : `repeat(auto-fill, minmax(min(100%, ${colWidth}), 1fr))`
    let style = `display: grid; grid-template-columns: ${cols}; gap: ${GAP} var(--lumo-space-l, 1.5rem); align-items: start;`
    if (metadata.labelsAside) style += ` --mateu-label-width: ${metadata.itemLabelWidth || '10rem'};`
    if (metadata.fullWidth) style += ' width: 100%;'
    style += component.style ?? ''
    return html`
        <div id="${domIdOf(component.id)}" style="${style}" class="${component.cssClasses}" slot="${component.slot || nothing}">
            ${component.children?.map(child => renderFormComponent(metadata, container, child, baseUrl, state, data, appState, appData))}
        </div>
    `
}

export const renderFormComponent = (form: FormLayout, container: LitElement, component: Component, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData): TemplateResult => {
    if (component.type == ComponentType.ClientSide && (component as ClientSideComponent).metadata?.type == ComponentMetadataType.FormRow) {
        return renderFormRow(form, container, component as ClientSideComponent, baseUrl, state, data, appState, appData)
    }
    if (component.type == ComponentType.ClientSide && (component as ClientSideComponent).metadata?.type == ComponentMetadataType.FormItem) {
        return renderFormItem(form, container, component as ClientSideComponent, baseUrl, state, data, appState, appData)
    }
    const colspan = fieldColspan(component)
    const cell = form.labelsAside
        ? wrapWithFormItem(container, component, baseUrl, state, data, appState, appData)
        : renderComponent(container, component, baseUrl, state, data, appState, appData)
    // The shared grid-cell primitive (coherence-plan #9): the form wraps EVERY field (alwaysWrap)
    // so each gets the min-width:0 cell; the general ResponsiveGrid shares the same span cell.
    return gridCell(colspan, cell, true)
}

const fieldColspan = (component: Component): number => {
    if (component.type == ComponentType.ClientSide) {
        const md = (component as ClientSideComponent).metadata
        if (md?.type == ComponentMetadataType.FormField) return (md as FormField).colspan || 1
    }
    return 1
}

export const wrapWithFormItem = (container: LitElement, component: Component, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    if (component.type == ComponentType.ClientSide && (component as ClientSideComponent).metadata?.type == ComponentMetadataType.FormField && ((component as ClientSideComponent).metadata as FormField).label) {
        const field = (component as ClientSideComponent).metadata as FormField
        const fieldLabel = field.label?.includes('${') ? (container as any)._evalTemplate(field.label) : field.label
        return html`
            <div style="display: flex; gap: ${GAP}; align-items: baseline;">
                <label style="flex: 0 0 var(--mateu-label-width, 10rem); color: var(--lumo-secondary-text-color, #667);">${fieldLabel}</label>
                <div style="flex: 1; min-width: 0;">${renderComponent(container, component, baseUrl, state, data, appState, appData, true)}</div>
            </div>
        `
    }
    return renderComponent(container, component, baseUrl, state, data, appState, appData)
}

/**
 * A FormItem: the components that make up ONE field, in one cell of the form layout (as wide as
 * its widest field). With labels aside, the first labelled field's label heads the item. It is drawn
 * by its form layout — the shared switch has no entry for it, and it used to fall through to
 * "Unknown metadata type FormItem".
 */
export const renderFormItem = (form: FormLayout, container: LitElement, item: ClientSideComponent, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    const children = item.children ?? []
    const colspan = Math.max(1, ...children.map(fieldColspan))
    const labelled = form.labelsAside ? formItemLabelOf(children) : undefined
    const body = html`<div style="display: flex; flex-direction: column; gap: var(--lumo-space-s, .5rem); min-width: 0; ${item.style ?? ''}" class="${item.cssClasses ?? nothing}">
        ${children.map(child => renderComponent(container, child, baseUrl, state, data, appState, appData, child === labelled?.field))}
    </div>`
    const cell = labelled
        ? html`<div style="display: flex; gap: ${GAP}; align-items: baseline;">
                <label style="flex: 0 0 var(--mateu-label-width, 10rem); color: var(--lumo-secondary-text-color, #667);">${formItemLabelText(container, labelled.label)}</label>
                <div style="flex: 1; min-width: 0;">${body}</div>
            </div>`
        : body
    return gridCell(colspan, cell, true)
}

/** The first child of a FormItem that is a labelled FormField — the item's label when labels sit aside. */
export const formItemLabelOf = (children: Component[]): { field: Component, label: string } | undefined => {
    for (const child of children) {
        if (child.type == ComponentType.ClientSide && (child as ClientSideComponent).metadata?.type == ComponentMetadataType.FormField) {
            const label = ((child as ClientSideComponent).metadata as FormField).label
            if (label) return { field: child, label }
        }
    }
    return undefined
}

/** A label as shown: its `${…}` interpolated by the container. */
export const formItemLabelText = (container: LitElement, label: string): string =>
    label.includes('${') ? (container as unknown as { _evalTemplate: (s: string) => string })._evalTemplate(label) : label

export const renderFormRow = (form: FormLayout, container: LitElement, tab: ClientSideComponent, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    return html`
        <div style="grid-column: 1 / -1; display: flex; gap: ${GAP}; flex-wrap: wrap;">
            ${tab.children?.map(child => html`<div style="flex: 1 1 ${100 / Math.max(1, tab.children!.length)}%; min-width: min(100%, 13rem);">${renderFormComponent(form, container, child, baseUrl, state, data, appState, appData)}</div>`)}
        </div>
    `
}

const flexLayout = (direction: 'row' | 'column', container: LitElement, component: Component, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    const metadata = (component as ClientSideComponent).metadata as (HorizontalLayout & VerticalLayout)
    let style = `display: flex; flex-direction: ${direction};`
    if (metadata.spacing) style += ` gap: ${GAP};`
    if (metadata.padding) style += ' padding: var(--lumo-space-m, 1rem);'
    if (metadata.wrap) style += ' flex-wrap: wrap;'
    if (metadata.fullWidth) style += ' width: 100%;'
    const justifyContent = justifyContentOf(metadata.justification)
    if (justifyContent) style += ` justify-content: ${justifyContent};`
    const crossAlign = direction === 'row'
        ? (metadata as HorizontalLayout).verticalAlignment
        : (metadata as VerticalLayout).horizontalAlignment
    if (crossAlign) style += ` align-items: ${crossAlign};`
    style += component.style ?? ''
    return html`
        <div id="${domIdOf(component.id)}" style="${style}" class="${component.cssClasses}" slot="${component.slot ?? nothing}">
            ${component.children?.map(child => renderComponent(container, child, baseUrl, state, data, appState, appData))}
        </div>
    `
}

export const renderHorizontalLayout = (container: LitElement, component: Component, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) =>
    flexLayout('row', container, component, baseUrl, state, data, appState, appData)

export const renderVerticalLayout = (container: LitElement, component: Component, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) =>
    flexLayout('column', container, component, baseUrl, state, data, appState, appData)

/** The width the master starts with: what it says, or its half. */
export const splitMasterStyle = (metadata: SplitLayout): string =>
    `flex: ${metadata.masterWidth ? '0 0 ' + metadata.masterWidth.replace(/[;{}]/g, '') : '1'}; min-width: 0; min-height: 0;`

/** A split layout whose master has a name folds it where there is no room for both. */
export const foldingSplit = (metadata: SplitLayout, slot: string | undefined, split: TemplateResult): TemplateResult =>
    metadata.masterLabel
        ? html`<mateu-split-fold label="${metadata.masterLabel}" slot="${slot ?? nothing}" style="align-self: stretch;"><style>${SPLIT_FOLD_CSS}</style>${split}</mateu-split-fold>`
        : split

export const renderSplitLayout = (container: LitElement, component: Component, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    const metadata = (component as ClientSideComponent).metadata as SplitLayout
    const dir = metadata.orientation === 'vertical' ? 'column' : 'row'
    let style = `display: flex; flex-direction: ${dir}; gap: var(--lumo-space-s, 0.5rem);`
    if (metadata.fullWidth) style += ' width: 100%;'
    style += component.style ?? ''
    return foldingSplit(metadata, component.slot, html`
        <div id="${domIdOf(component.id)}" style="${style}" class="${component.cssClasses}" slot="${metadata.masterLabel ? nothing : component.slot ?? nothing}">
            <div data-split-master style="${splitMasterStyle(metadata)}">${renderComponent(container, component.children![0], baseUrl, state, data, appState, appData)}</div>
            <div data-split-detail style="flex: 1; min-width: 0; min-height: 0;">${renderComponent(container, component.children![1], baseUrl, state, data, appState, appData)}</div>
        </div>
    `)
}

export const renderMasterDetailLayout = (container: LitElement, component: Component, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    const staticDetail = component.children && component.children.length > 1 ? component.children[1] : null
    const dynamicDetail = data?.detailComponent ?? null
    const hasDetail = !!(data?.hasDetail) || !!staticDetail
    const detailContent = dynamicDetail ?? staticDetail
    // orientation vertical: the detail sits BELOW the master
    const direction = ((component as ClientSideComponent).metadata as MasterDetailLayout)?.orientation === 'vertical' ? 'column' : 'row'
    return html`
        <div id="${domIdOf(component.id)}" style="display: flex; flex-direction: ${direction}; gap: var(--lumo-space-m, 1rem); align-self: stretch; min-width: 0; ${component.style ?? ''}" class="${component.cssClasses}" slot="${component.slot ?? nothing}">
            <div style="flex: 1; min-width: 0;">${renderComponent(container, component.children![0], baseUrl, state, data, appState, appData)}</div>
            ${hasDetail && detailContent
                ? html`<div style="flex: 1; min-width: 0;">${renderComponent(container, detailContent, baseUrl, state, data, appState, appData)}</div>`
                : html`<div style="flex: 1; display: flex; align-items: center; justify-content: center; color: var(--lumo-secondary-text-color, #888); font-size: var(--lumo-font-size-s, .875rem);">${chromeText('selectItemForDetails')}</div>`}
        </div>
    `
}

/** Neutral tabs degrade to a native <details> disclosure per tab (first one open) — no JS. */
export const renderTabLayout = (container: LitElement, component: ClientSideComponent, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    let style = component.style ?? ''
    if ((component.metadata as TabLayout).fullWidth) style += ' width: 100%;'
    const activeIndex = Math.max(0, (component.children ?? []).findIndex(child => ((child as ClientSideComponent).metadata as Tab).active))
    return html`
        <div id="${domIdOf(component.id)}" style="${style}" class="${component.cssClasses}" slot="${component.slot ?? nothing}">
            ${component.children?.map((child, index) => {
                const cs = child as ClientSideComponent
                const rawLabel = (cs.metadata as Tab).label
                const label = rawLabel?.includes('${') ? (container as any)._evalTemplate(rawLabel) : rawLabel
                return html`
                    <details data-node-id="${nodeIdAttr(cs)}" ?open="${index === activeIndex}" style="border-bottom: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.1));">
                        <summary style="cursor: pointer; padding: var(--lumo-space-s, .5rem) 0; font-weight: 600;">${label}</summary>
                        <div style="padding: var(--lumo-space-m, 1rem) 0;">
                            ${lazyTabPanel((cs.metadata as Tab).lazy, () => cs.children?.map(grandChild => renderComponent(container, grandChild, baseUrl, state, data, appState, appData)))}
                        </div>
                    </details>
                `
            })}
        </div>
    `
}

export const renderTab = (container: LitElement, tab: ClientSideComponent, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    const rawLabel = (tab.metadata as Tab).label
    const label = rawLabel?.includes('${') ? (container as any)._evalTemplate(rawLabel) : rawLabel
    return html`
        <div tab="${label}" data-node-id="${nodeIdAttr(tab)}" style="padding: var(--lumo-space-m, 1rem) 0;">
            ${tab.children?.map(child => renderComponent(container, child, baseUrl, state, data, appState, appData))}
        </div>
    `
}

export const renderAccordionLayout = (container: LitElement, component: Component, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    const metadata = (component as ClientSideComponent).metadata as AccordionLayout
    let style = component.style ?? ''
    if (metadata.fullWidth) style += ' width: 100%;'
    return html`
        <div style="${style}" class="${component.cssClasses}" slot="${component.slot ?? nothing}">
            ${(component as ClientSideComponent).children?.map(child => renderAccordionPanel(container, child as ClientSideComponent, baseUrl, state, data, appState, appData, metadata.variant))}
        </div>
    `
}

export const renderAccordionPanel = (container: LitElement, panel: ClientSideComponent, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData, _variant: AccordionLayoutVariant | undefined) => {
    const metadata = panel.metadata as AccordionPanel
    const label = metadata.label?.includes('${') ? (container as any)._evalTemplate(metadata.label) : metadata.label
    return html`
        <details data-node-id="${nodeIdAttr(panel)}" ?open="${metadata.active}" style="border-bottom: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.1)); ${panel.style ?? ''}" class="${panel.cssClasses}">
            <summary style="cursor: pointer; padding: var(--lumo-space-s, .5rem) 0; font-weight: 600; ${metadata.disabled ? 'pointer-events: none; opacity: .5;' : ''}">${label}</summary>
            <div style="padding: var(--lumo-space-s, .5rem) 0;">
                ${panel.children?.map(child => renderComponent(container, child, baseUrl, state, data, appState, appData))}
            </div>
        </details>
    `
}

export const renderScroller = (container: LitElement, component: Component, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    return html`
        <div style="overflow: auto; ${component.style ?? ''}" class="${component.cssClasses}" slot="${component.slot ?? nothing}">
            ${component.children?.map(child => renderComponent(container, child, baseUrl, state, data, appState, appData))}
        </div>
    `
}

/**
 * FullWidth stretches its CONTENT across the row, not only its own box: a column flex that
 * stretches its items (a button inside used to keep its natural width in a 100%-wide div).
 */
export const FULL_WIDTH_STYLE = 'width: 100%; display: flex; flex-direction: column; align-items: stretch;'

export const renderFullWidth = (container: LitElement, component: Component, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    return html`
        <div style="${FULL_WIDTH_STYLE} ${component.style ?? ''}" class="${component.cssClasses}" slot="${component.slot ?? nothing}">
            ${component.children?.map(child => renderComponent(container, child, baseUrl, state, data, appState, appData))}
        </div>
    `
}

export const renderContainer = (container: LitElement, component: Component, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    return html`
        <div style="max-width: min(100%, 1200px); margin: auto; ${component.style}" class="${component.cssClasses}" slot="${component.slot ?? nothing}">
            ${component.children?.map(child => renderComponent(container, child, baseUrl, state, data, appState, appData))}
        </div>
    `
}

/**
 * A board is a STACK of rows (each row's items share its width, see renderBoardLayoutRow). It used
 * to be an auto-fit grid whose cells were the rows themselves, so the rows sat side by side and
 * the board's row structure was lost.
 */
export const renderBoardLayout = (container: LitElement, component: ClientSideComponent, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    return html`
        <div style="display: flex; flex-direction: column; gap: ${GAP}; width: 100%; ${component.style ?? ''}" class="${component.cssClasses}" slot="${component.slot ?? nothing}">
            ${component.children?.map(child => renderComponent(container, child, baseUrl, state, data, appState, appData))}
        </div>
    `
}

export const renderBoardLayoutRow = (container: LitElement, component: ClientSideComponent, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    return html`
        <div style="display: flex; gap: ${GAP}; flex-wrap: wrap; ${component.style ?? ''}" class="${component.cssClasses}">
            ${component.children?.map(child => renderComponent(container, child, baseUrl, state, data, appState, appData))}
        </div>
    `
}

export const renderBoardLayoutItem = (container: LitElement, component: ClientSideComponent, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    const metadata = component.metadata as BoardLayoutItem
    return html`
        <div style="flex: ${metadata.boardCols || 1} 1 0; min-width: min(100%, 12rem); display: flex; flex-direction: column; align-items: stretch; ${component.style ?? ''}" class="${component.cssClasses}">
            ${component.children?.map(child => renderComponent(container, child, baseUrl, state, data, appState, appData))}
        </div>
    `
}
