import { heldBy } from "@infra/ui/echo";
import { unconfirmedStepUpOf, UnconfirmedStepUpError, type UnconfirmedStepUp } from '@infra/http/stepUp.ts'
import {customElement, property} from "lit/decorators.js";
import { readsRouteScope } from '@infra/http/routeScope.ts'
import { standInForOnLoad } from "@infra/ui/onLoadTimes.ts";
import { jsonSafe } from '@infra/http/jsonTemplate.ts'
import { UnknownRestSourceError, viaProxy } from '@infra/http/restSourceCatalogue.ts'
import { ExternalRestError, fieldErrorTarget } from '@infra/http/serviceMessage.ts'
import { fieldErrorsFrom } from '@infra/http/restFailure.ts'
import {css, html, nothing, PropertyValues, TemplateResult, unsafeCSS} from "lit";
import {badge} from '@infra/ui/badgeStyles.ts';
import { linkStyles } from "@infra/ui/linkStyles.ts";
import './mateu-map'
import './mateu-markdown'
import './mateu-form'
import './mateu-table-crud'
import './mateu-app'
import './mateu-api-caller'
import './mateu-cookie-consent'
import './mateu-ux'
import './mateu-event-interceptor'
import './mateu-dialog'
import './mateu-drawer'
import './mateu-page'
import ComponentElement from "@infra/ui/ComponentElement";
import ServerSideComponent from "@mateu/shared/apiClients/dtos/ServerSideComponent";
import {TriggerType} from "@mateu/shared/apiClients/dtos/componentmetadata/TriggerType";
import Action from "@mateu/shared/apiClients/dtos/componentmetadata/Action";
import {renderComponent, stamped} from "@infra/ui/renderers/renderComponent.ts";
import {ComponentType} from "@mateu/shared/apiClients/dtos/ComponentType";
import {ComponentMetadataType} from "@mateu/shared/apiClients/dtos/ComponentMetadataType";
import {renderPage} from "@infra/ui/renderers/pageRenderer.ts";
import {renderCrud} from "@infra/ui/renderers/crudRenderer.ts";
import ClientSideComponent from "@mateu/shared/apiClients/dtos/ClientSideComponent";
import './mateu-chart'
import './mateu-bpmn'
import './mateu-debug-overlay'
import { shortcutMatchesEvent } from './shortcuts'
import { isCharacterKeyShortcut, isTypingTarget, singleKeyShortcutsOn } from './appShortcuts'
import { resolveComponentState } from './common'
import { collectHostSaveIslands, hostSaveIslandComponents, withIslands } from './hostSaveIslands'
import { dismissKeyedToast, notify as showToast, toastMark, VALIDATION_TOAST } from "@application/Notifier.ts";
import {componentRenderer} from "@infra/ui/renderers/ComponentRenderer.ts";
import { needsComposedHeading, opensWithOwnHeading } from "@infra/ui/composedHeading.ts";
import { goToStep, wizardStepOf } from "@infra/ui/wizardStep.ts";
import { embeddingChromeOf, insideIsland } from "@infra/ui/embeddedChrome.ts";
import { actionOriginOf } from "@infra/ui/actionOrigin.ts";
import {RuleAction} from "@mateu/shared/apiClients/dtos/componentmetadata/RuleAction.ts";
import { missingRuleRequired, ruleRequiredFields } from "@infra/ui/ruleRequired.ts";
import {RuleFieldAttribute} from "@mateu/shared/apiClients/dtos/componentmetadata/RuleFieldAttribute.ts";
import {RuleResult} from "@mateu/shared/apiClients/dtos/componentmetadata/RuleResult.ts";
import type Rule from "@mateu/shared/apiClients/dtos/componentmetadata/Rule.ts";

/**
 * Whether a state carries anything JSON would keep — what the old `JSON.stringify(state) != '{}'`
 * guard tested, without serialising the whole state on every update.
 */
const hasEntries = (state: Record<string, any> | undefined): boolean => {
    if (!state) return false
    for (const key of Object.keys(state)) {
        const v = state[key]
        if (v !== undefined && typeof v !== 'function' && typeof v !== 'symbol') return true
    }
    return false
}
import Validation from "@mateu/shared/apiClients/dtos/componentmetadata/Validation.ts";
import {evaluateExpression, interpolate, interpolateAndEvaluate, templateResolver} from "@infra/ui/interpolation.ts";
import {leaveToRoute, navigateToRoute} from "@infra/ui/rowRoute.ts";
import { restActionSettlesTheForm } from "./restActionSettles";
import {fetchExternalJson, getByPath, proxiedCallOf} from "@infra/http/externalOptions.ts";
import { hasRestSourceInterceptor, interceptRestSource } from '@infra/http/restInterceptor.ts'
import RestActionDto from "@mateu/shared/apiClients/dtos/componentmetadata/RestActionDto.ts";
import {pendingActions, pendingKey} from "@infra/ui/pendingActions.ts";
import {isIdempotentAction} from "@infra/http/retryPolicy.ts";
import {isLocalRequest} from "@infra/http/localRequests.ts";
import {announceBusy, clearPending, decorable, markPending, originOf} from "@infra/ui/pendingIndicator.ts";
import {announceLocalFeedback} from "@infra/ui/waitIndicator.ts";
import {runDeclaredFlow} from "@infra/ui/flowRunner.ts";
import { flowTokenOf, waitingFlowOf, webFlowHost, type FlowToken } from "@infra/ui/flowHost.ts";
import { runFlow, type FlowOutcome } from "@infra/ui/flowSteps.ts";
import {getCatalogueAction} from "@infra/ui/actionCatalogue.ts";
import {inAppRoute} from "@infra/ui/shellFlows.ts";
import type UICommand from "@mateu/shared/apiClients/dtos/UICommand.ts";
import {applySizing, SizableHost} from "@infra/ui/sizing.ts";
import { opensOnFocus } from '@infra/ui/opensOnFocus.ts'
import { confirmationAskedOf, confirmationDialogTexts, withResolvedTexts } from '@infra/ui/confirmationTexts.ts'
import { openConfirmDialog } from '@infra/ui/confirmDialog.ts'
import { fabStyles } from '@infra/ui/layout/fabRail.ts'
import { safeNavigate } from '@infra/ui/safeNavigate.ts'
import { runJs } from '@infra/ui/runJs.ts'
import { chromeText, chromeTextf } from '@infra/ui/chromeTexts.ts'
import { invalidPartsOf, partsOf, partsSignature, webPartLoads, type DeferredPartsHostElement } from '@infra/ui/webPartLoads.ts'
import type { InvalidPart } from '@infra/ui/deferredPartsTree.ts'
import type { DeferredParts, PartView } from '@infra/ui/deferredPartsHost.ts'
import { ACTION_SUCCEEDED_EVENT } from '@infra/ui/deferredColumns.ts'

import type UIFragment from "@mateu/shared/apiClients/dtos/UIFragment";
import { UIFragmentAction } from "@mateu/shared/apiClients/dtos/UIFragmentAction.ts";

import { sameValue, sentInDrawing, sentWith } from "@infra/ui/echo";
import { isDefaultValue, keySays, partAfter, relationOf } from "@infra/ui/answerKeys.ts";

/**
 * The record a page shows (its `id`), if it has one yet: part of what its parts were loaded for. An unfilled id is
 * none (null, "", and 0: a primitive `long id` not saved yet), so its first save is the same record getting its id.
 */
const recordKeyOf = (state: Record<string, unknown> | undefined): string | undefined => {
    const id = state?.id
    return id === null || id === undefined || id === '' || id === 0 ? undefined : String(id)
}

/** The transport's default ceiling for a call (AxiosMateuApiClient): a press waits for a run at most this long. */
const NO_ID_WAIT_CEILING_MS = 60_000

/** How many times one save goes back to its parts' gate (each pass waits) before it is refused. */
const SAVE_GATE_PASSES = 3

/** Edits the person made (value-changed, not seeds, loads or rules), anywhere on the page: "typed since". */
let userEdits = 0

/** What a form holds, as compared between two of its saves (an AutoSave whose turn comes goes only if it changed). */
const formText = (form: { state?: unknown }): string => {
    try { return JSON.stringify(form.state ?? {}) } catch { return String(Math.random()) }
}

/** The detail of an action on its way to the server, when it is a save of a form (`_saveForm`, set past the gate). */
type SaveDetail = Record<string, unknown> & {
    actionId: string
    parameters?: Record<string, unknown>
    _saveForm?: MateuComponent
    _autoSave?: boolean
    /** sent because the save before it failed: if it fails too, the AutoSaves of its form stop until the next edit */
    _afterFailure?: boolean
    _originElement?: Element
}

/** A save waiting for the run of its action in flight: one per form (a pressed Save takes an AutoSave's place). */
interface SaveTurn {
    actionId: string
    form: MateuComponent
    records: number[]
    holders: MateuComponent[]
    view: string | undefined
    /** the form's id when it came: another non-empty id at its turn is another record, whatever an answer said */
    id: unknown
    detail: SaveDetail
    pressed: boolean
    control?: Element
}

/** An AutoSave the parts gate refused, kept to run again when the parts are there (A20). */
interface AutoSaveRetry {
    actionId: string
    form: MateuComponent
    holders: MateuComponent[]
    /** the record each holder showed (`_record`) */
    bindings: number[]
    view: string | undefined
    retries: number
    last: string
    text?: string
    notSaving?: string
    again?: () => void
    unwatch: () => void
}

/** Several pages' save gates as one: the first refusal, else waiting if any waits, else go. */
const gateOfAll = (parts: readonly DeferredParts[]): SaveGate => {
    const gates = parts.map((p) => p.gate())
    return gates.find((g) => g.kind === 'refuse') ?? gates.find((g) => g.kind !== 'go') ?? { kind: 'go' }
}
import { FETCH_TIMEOUT_MS, intoKeys, type LoadDto, type SaveGate, type StateChangeOrigin } from '@infra/ui/deferredParts.ts'
import { rowColumnsOf, rowErrors, rowGridsOf, rowValidationsOf, type RowErrors } from '@infra/ui/gridRows.ts'
import { unreadableInputsOf } from '@infra/ui/unreadableInputs.ts'
import { dirtyGuard, enclosingOverlay } from '@infra/ui/dirtyGuard.ts'
import { refusedValueIn } from '@infra/ui/matrixRefused.ts'
import { showAcceptedValues, withoutAccepted } from '@infra/ui/matrixAccepted.ts'
import { isConflictDialogAnswer, isLeaveAction } from '@infra/ui/leaveActions.ts'
import { hasSelection, SELECTION_CHANGED_EVENT } from '@infra/ui/selectionGate.ts'
import { humanizeFieldId } from '@infra/ui/humanize.ts'
import { ISLAND_HOST_STYLE } from '@infra/ui/islandHost.ts'
import { MESSAGE_PAGE_STYLES } from '@infra/ui/layout/messagePage.ts'
import { revealHiddenAncestors } from "@infra/a11y/revealInvalid.ts";
import { declaredPageSizeOf } from "@infra/ui/embeddedIsland.ts";
import { viewKeyOf } from "@infra/ui/viewIdentity.ts";

let _pendingInitiatorComponent: MateuComponent | null = null

/** `fieldId` is a field of a list field's row editor: some dash-separated prefix of it names a list in the state. */
export const isListEditorField = (fieldId: string, state: Record<string, unknown> | undefined): boolean => {
    if (!fieldId.includes('-')) return false
    const parts = fieldId.split('-')
    for (let i = 1; i < parts.length; i++) {
        if (Array.isArray(state?.[parts.slice(0, i).join('-')])) return true
    }
    return false
}

/** How the transport tells a run it ended: with what its answer closed, or the status it was refused with. */
type SettleAction = (outcome: FlowOutcome, answer?: { closesOverlay?: boolean, status?: number }) => void

const OVERLAYS = ['mateu-dialog', 'mateu-drawer', 'mateu-action-panel']

/** Whether the event comes from inside a dialog, drawer or action panel this component holds. */
const pressedInOverlayOf = (component: Element, e: Event): boolean => {
    const path = e.composedPath()
    const here = path.indexOf(component)
    return here > 0 && path.slice(0, here).some(node => OVERLAYS.includes((node as Element).localName))
}

@customElement('mateu-component')
export class MateuComponent extends ComponentElement implements DeferredPartsHostElement {



    protected createRenderRoot(): HTMLElement | DocumentFragment {
        if (componentRenderer.mustUseShadowRoot()) {
            return super.createRenderRoot()
        }
        return this;
    }

    @property()
    baseUrl = ''
    @property()
    route = ''
    @property()
    consumedRoute = ''

    formerState: Record<string, any> = {}


    /**
     * Runs the component's client-side rules to completion, synchronously: the value rules
     * (SetStateValue / SetDataValue) until they settle, then the effects (actions, RunJS,
     * attributes, classes, styles) once, against the final state.
     *
     * The lifecycle does the same in two halves: the values in willUpdate() — before the render,
     * so a change renders ONCE — and the effects in updated(), when the DOM they touch exists.
     */
    applyRules = () => {
        const matched = this._settleRuleValues()
        if (matched) this._runRuleEffects(matched)
    }

    /** Rules whose filter matched in the last settled pass, waiting for updated() (see willUpdate). */
    private _pendingRuleEffects?: Rule[]

    /** How many value passes may chain (a rule feeding another) before we stop: a guard, not a limit. */
    private static readonly MAX_RULE_PASSES = 10

    private _ruleContext() {
        const state = this.state
        const data = this.data
        const appState = this.appState
        const appData = this.appData
        const component = this.component
        // Rule expressions see state/data/appState/appData/component by name, evaluated by the
        // sandboxed expression evaluator (no eval: CSP-safe). Both preserve the typed
        // (non-string) result of the expression (e.g. booleans).
        return {
            evalExpr: (expr: string): any =>
                evaluateExpression(expr, state, data, { appState, appData, component }),
            evalTemplate: (tmpl: string): any =>
                interpolateAndEvaluate(tmpl, state, data, appState, appData, { component }),
            // RunJS rules evaluate a statement body (not an expression): opt-in only (runJs.ts).
            runJsContext: { state, data, appState, appData, component },
        }
    }

    /**
     * The value rules, pass after pass, until a pass changes no state (each pass sees what the
     * previous one wrote, as the old one-pass-per-update loop did). Returns the rules whose filter
     * matched in the final pass — up to a Stop — or undefined when the component has no rules.
     */
    private _settleRuleValues(): Rule[] | undefined {
        const rules = (this.component as ServerSideComponent)?.rules
        if (!rules || rules.length === 0) return undefined
        let matched: Rule[] = []
        for (let pass = 0; pass < MateuComponent.MAX_RULE_PASSES; pass++) {
            const { evalExpr, evalTemplate } = this._ruleContext()
            const newState = {...this.state}
            const newData = {...this.data}
            let stateUpdated = false
            let dataUpdated = false
            matched = []
            for (let ruleIndex = 0; ruleIndex < rules.length; ruleIndex++) {
                const rule = rules[ruleIndex]
                try {
                    if (!evalExpr(rule.filter)) continue
                    matched.push(rule)
                    if (RuleAction.SetStateValue == rule.action || RuleAction.SetDataValue == rule.action) {
                        const target = RuleAction.SetStateValue == rule.action?newState:newData
                        const fieldNames = rule.fieldName.split(',')
                        for (let fieldIndex = 0; fieldIndex < fieldNames.length; fieldIndex++) {
                            const fieldName = fieldNames[fieldIndex]
                            if (!target[fieldName] || target[fieldName] != rule.value) {
                                const value = rule.expression?evalTemplate(rule.expression):rule.value
                                const propertyName =  RuleFieldAttribute.none == rule.fieldAttribute?fieldName:fieldName + '.' + rule.fieldAttribute
                                if (value != target[propertyName]) {
                                    target[propertyName] = value
                                    if (RuleAction.SetStateValue == rule.action) {
                                        stateUpdated = true
                                    }
                                    if (RuleAction.SetDataValue == rule.action) {
                                        dataUpdated = true
                                    }
                                }
                            }
                        }
                    }
                    if (RuleResult.Stop == rule.result) {
                        break
                    }
                } catch (e) {
                    console.error('rule failed', rule, e)
                }
            }
            if (stateUpdated) {
                this.state = newState
            }
            if (dataUpdated) {
                this.data = newData
            }
            if (!stateUpdated) break
            this.checkValidations()
        }
        return matched
    }

    /** The rules that act on something other than the values, for the rules that matched. */
    private _runRuleEffects(matched: Rule[]) {
        const { evalExpr, runJsContext } = this._ruleContext()
        for (const rule of matched) {
            try {
                if (RuleAction.RunAction == rule.action) {
                    this.manageActionRequestedEvent(new CustomEvent('action-requested', {
                        detail: {
                            actionId: rule.actionId
                        },
                        bubbles: true,
                        composed: true
                    }))
                }
                if (RuleAction.RunJS == rule.action) {
                    runJs(rule.value as string, runJsContext)
                }
                if (RuleAction.SetAttributeValue == rule.action) {
                    const value = rule.expression?evalExpr(rule.expression):rule.value
                    if ('disabled' == rule.fieldAttribute) {
                        if (value) {
                            this.shadowRoot?.getElementById(rule.fieldName)?.setAttribute(rule.fieldAttribute, 'disabled')
                        } else {
                            this.shadowRoot?.getElementById(rule.fieldName)?.removeAttribute(rule.fieldAttribute)
                        }
                        continue
                    }
                    this.shadowRoot?.getElementById(rule.fieldName)?.setAttribute(rule.fieldAttribute, value)
                }
                if (RuleAction.SetCssClass == rule.action) {
                    this.shadowRoot?.getElementById(rule.fieldName)?.setAttribute('class', rule.value as string)
                }
                if (RuleAction.SetStyle == rule.action) {
                    this.shadowRoot?.getElementById(rule.fieldName)?.style.setProperty(rule.expression as string, rule.value as string)
                }
            } catch (e) {
                console.error('rule failed', rule, e)
            }
        }
    }

    /**
     * Whether a validation is not this check's: an action naming its fields checks only those; any
     * other check leaves out the row editor of a list field (`<list>-<field>`, validated by that
     * editor's own save). A nested FORM's fields (`conditions-prices-season`, an @Inline or a tab
     * holding a sub-form, at any depth) are the page's and are checked with it — the server
     * re-checks the same (ServerConstraintCheck), and skipping them sent a doomed save whose
     * refusal named no field to reveal (design/backoffice-components.md A3).
     */
    skipValidation = (fieldsToValidate: string[] | undefined, validation: Validation) => {
        if (fieldsToValidate) return !!validation.fieldId && !fieldsToValidate.includes(validation.fieldId)
        return !!validation.fieldId && isListEditorField(validation.fieldId, this.state)
    }

    /** What the server refused in its last answer: field → message (showServiceFieldErrors). */
    private _refusedFields: Record<string, string> = {}

    /** The refusals of a field the user edits — and those that name no field of the form — or all. */
    private forgetRefusals = (fieldId?: string) => {
        const gone = Object.keys(this._refusedFields)
            .filter(name => !fieldId || name === fieldId || !(name in this.buildFieldLabelMap()))
        if (gone.length === 0) return
        const errors = { ...((this.data?.errors ?? {}) as Record<string, string[]>) }
        const left = { ...this._refusedFields }
        for (const name of gone) { delete left[name]; delete errors[name] }
        this._refusedFields = left
        this.data = { ...(this.data ?? {}), errors }
    }

    /** The fields a client-side rule made required at the last validation (see checkValidations). */
    private _ruleRequiredFields: string[] = []

    checkValidations = (fieldsToValidateString?: string) => {
        const fieldsToValidate = fieldsToValidateString?fieldsToValidateString.split(','):undefined
        const validatons = (this.component as ServerSideComponent).validations
        let valid = true
        let dataUpdated = false
        const data = this.data??{}
        const newData: Record<string, any> = {...this.data??{}, errors: {}}
        if (validatons) {
            for (let validationIndex = 0; validationIndex < validatons.length; validationIndex++) {
                const validation = validatons[validationIndex]
                if (this.skipValidation(fieldsToValidate, validation)) {
                    continue
                }
                const fieldNames = (validation.fieldId??'_component').split(',')
                for (let fieldIndex = 0; fieldIndex < fieldNames.length; fieldIndex++) {
                    const fieldName = fieldNames[fieldIndex]
                    newData['errors'][fieldName] = []
                }
            }
            for (let validationIndex = 0; validationIndex < validatons.length; validationIndex++) {
                const validation = validatons[validationIndex]
                if (this.skipValidation(fieldsToValidate, validation)) {
                    continue
                }
                try {
                    const result = (validation.condition && validation.condition.includes('${'))?this._evalTemplate(validation.condition):this._evalExpr(validation.condition)
                    const failed = validation.condition && !result
                    if (failed) {
                        valid = false
                        const fieldNames = (validation.fieldId??'_component').split(',')
                        for (let fieldIndex = 0; fieldIndex < fieldNames.length; fieldIndex++) {
                            const fieldName = fieldNames[fieldIndex]
                            let errors = newData['errors'][fieldName]
                            if (!errors) {
                                newData['errors'][fieldName] = []
                            }
                            errors = newData['errors'][fieldName]
                            if (!data[fieldName]) {
                                let message = validation.message
                                try {
                                    message = this._evalTemplate(validation.message)
                                } catch (ignored) {

                                }
                                errors.push(message)
                            }
                        }
                    }
                } catch (e) {
                    console.error('validation failed', validation, e)
                }
            }
        }
        // The cells of the grids edited in place: each shows the first rule of its column it breaks
        // (gridRows.ts); the rows the user added and left empty are not checked — the server drops them.
        const cellErrors: Record<string, RowErrors> = {}
        for (const grid of rowGridsOf(this.component)) {
            if (fieldsToValidate && !fieldsToValidate.includes(grid.fieldId)) continue
            const found = rowErrors(this.state?.[grid.fieldId], rowValidationsOf(grid), rowColumnsOf(grid),
                (condition, row) => evaluateExpression(condition, row, data, { appState: this.appState, appData: this.appData, component: this.component }))
            if (found.texts.length === 0) continue
            valid = false
            cellErrors[grid.fieldId] = found
            newData['errors'][grid.fieldId] = [...(newData['errors'][grid.fieldId] ?? []), ...found.texts]
        }
        newData['rowErrors'] = cellErrors
        // A field a client-side RULE makes required (`<field>.required`, e.g. the VAT number of a
        // company): refused empty like a declared @NotEmpty. The rule used to reach the browser and
        // change nothing — the empty value was sent and saved.
        const ruleRequired = ruleRequiredFields(data)
            .filter(field => !fieldsToValidate || fieldsToValidate.includes(field))
        for (const field of ruleRequired) {
            newData['errors'][field] = newData['errors'][field] ?? []
        }
        for (const field of missingRuleRequired(this.state, data, fieldsToValidate)) {
            valid = false
            newData['errors'][field].push(chromeText('fieldRequired'))
        }
        // A field whose text is not a value (an amount "12.3.4"): the state still holds the previous one.
        const unreadable = Object.entries(unreadableInputsOf(this)).filter(([field]) => fieldsToValidate
            ? fieldsToValidate.includes(field) : !isListEditorField(field, this.state))
        for (const [field, message] of unreadable) {
            valid = false
            newData['errors'][field] = [message]
        }
        // what the server refused stays until its field is edited or the form is sent again; it is not
        // a rule of the form, so it does not keep it from being sent
        for (const [field, message] of Object.entries(this._refusedFields)) {
            if (!newData['errors'][field]?.length) newData['errors'][field] = [message]
        }
        // (a field the rule USED to require is compared too, so its message goes once the rule lets go)
        const ruleRequiredBefore = this._ruleRequiredFields
        this._ruleRequiredFields = ruleRequired
        if (validatons || ruleRequired.length > 0 || ruleRequiredBefore.length > 0 || unreadable.length > 0
            || Object.keys(this._refusedFields).length > 0) {
            // The data is replaced (and the form re-rendered) only when the errors CHANGED: per
            // field, by their joined messages, plus any field whose errors are no longer computed
            // (they are dropped). Written as `a?[b]?.join(','):''` this used to parse as a ternary,
            // so the comparison never compared anything.
            const errorsOf = (errors: Record<string, string[]> | undefined, fieldName: string) =>
                errors?.[fieldName]?.join(',') ?? ''
            const oldErrors = data['errors'] as Record<string, string[]> | undefined
            const newErrors = newData['errors'] as Record<string, string[]>
            const fieldNames = new Set([...Object.keys(oldErrors ?? {}), ...Object.keys(newErrors)])
            for (const fieldName of fieldNames) {
                if (errorsOf(oldErrors, fieldName) != errorsOf(newErrors, fieldName)
                    || (oldErrors !== undefined && (fieldName in oldErrors) != (fieldName in newErrors))) {
                    dataUpdated = true
                    break
                }
            }
        }
        newData._valid = valid
        if (newData._valid != data._valid) {
            dataUpdated = true
        }
        if (dataUpdated) {
            this.data = newData
        }
    }

    private _autoSaveTimers: Map<string, ReturnType<typeof setTimeout>> = new Map()
    /** AutoSaves (action and form) waiting for the parts (A20): a later tick doesn't queue a second one. */
    private _autoSaveGated: { actionId: string, form: MateuComponent }[] = []
    /**
     * AutoSaves the parts gate refused (A20): what they said (said once per failure) and how to run them again,
     * once, when the parts are there — or when a Retry fails, to say it again. Dropped on another record or view,
     * or when a save of the form went through.
     */
    private _autoSaveRetries: AutoSaveRetry[] = []
    /** The refused AutoSaves (here or of a page above) that this view's parts hold back. */
    private _autoSaveRefusals: Set<AutoSaveRetry> = new Set()

    onChange = () => {
        this.applyRules()
    }


    // ── parts that load after the page (`load`, 3.5) ─────────────────────────────────────────

    private _deferredParts: DeferredParts | undefined
    private _partsSignature = ''
    private _invalidParts: InvalidPart[] = []
    private readonly _partWatchers = new Set<() => void>()
    /** Where the state's latest change came from (a load's merge never reloads an unknown key). */
    private _stateOrigin: StateChangeOrigin | undefined
    /** Ordinary actions of the page sent and not settled (a load's rerun waits for them). */
    private readonly _actionsInFlight = new Map<number, number>()
    private _actionSeq = 0

    /**
     * What the page's parts were loaded for (A18): one view as the server drew it, and one record.
     * A server redraw (in place too), another component bound by the parent, or another record
     * makes a new binding: its parts belong to it, a late answer of the old one is dropped, and a
     * save waiting for parts is cancelled when the binding it waited on is gone.
     */
    private _binding = 0
    /**
     * The number of the record on screen (a request remembers the one it left from: echo.ts). It moves less often than
     * `_binding`: a redraw known to be the same record (`sameRecord`, or the same non-empty id on both sides), or the
     * parent binding another component for the same record, is a new drawing of the same record. An answer to a
     * request from another record is not read as this one's; one from an older drawing of this record is (A19).
     */
    private _record = 0
    drawingNumber = () => this._record
    private _bindingViewId: string | undefined
    private _bindingRecord: unknown = undefined
    /** A server fragment redrew this view (applyFragment changes the component in place). */
    private _redrawn = false
    /**
     * The redraw was an answer's, and `_record` was already settled for it: what it drew (component and state), so a
     * parent binding something else before the element updates (same tick) is not taken for the answer's drawing.
     */
    private _answerDrew: { component: unknown, state: unknown } | undefined
    private _noteAnswerDrew() { this._answerDrew = { component: this.component, state: this.state } }
    /** The parts loaded in this binding when the element was detached (kept when it is attached again). */
    private _loadedWhenDetached: string[] | undefined

    /** A drawing an answer started (A19): the parts it keeps loaded and the keys their first load doesn't write. */
    private _nextDrawing: { keep: string[], hold: string[] } | undefined

    applyFragment(fragment: UIFragment) {
        if (this.id != fragment.targetComponentId) return super.applyFragment(fragment)
        const redraw = !!fragment.component && fragment.action !== UIFragmentAction.Add
        const answered = fragment.state as Record<string, unknown> | undefined
        const defs = this._partDefs
        // a state answer to a request that left from another record (one not known to be this one was drawn since):
        // not this view's values any more — they would put the old record back over the one on screen
        const bornIn = sentInDrawing(fragment, this)
        if (!redraw && answered && this._deferredParts && bornIn !== undefined && bornIn !== this._record) {
            const { state: _old, ...rest } = fragment as UIFragment & Record<string, unknown>
            return super.applyFragment(rest as unknown as UIFragment)
        }
        if (!this._deferredParts || !defs.length || (!redraw && !answered)) {
            if (redraw) {
                this._redrawn = true; this._nextDrawing = undefined
                // (a key about the request's own record says nothing about another one on screen since)
                const stale = bornIn !== undefined && bornIn !== this._record
                if (stale || !this._knownSame(fragment, (answered ?? {}) as Record<string, unknown>, { ...(this.state ?? {}) })) this._record++
            }
            super.applyFragment(fragment)
            if (redraw) this._noteAnswerDrew()
            return
        }
        // what an answer says about the keys the parts load, against what its request sent (A19)
        const before = { ...(this.state ?? {}) }
        const sentText = sentWith(fragment, this)
        let sent: Record<string, unknown> = before
        try { if (sentText) sent = (JSON.parse(sentText) ?? before) as Record<string, unknown> } catch { /* the state now */ }
        const state = answered ?? {}
        // an answer to a request from another record than the one on screen: nothing here is trusted over it
        const stale = bornIn !== undefined && bornIn !== this._record
        const relation = stale ? 'different'
            : relationOf((fragment as { sameRecord?: boolean }).sameRecord, sent.id, 'id' in state ? state.id : sent.id)
        // another record, or a redraw not known to be the same one, starts a record of its own
        if (stale || relation === 'different' || (redraw && !this._knownSame(fragment, state, sent))) this._record++
        const edited = new Set(this.locallyEditedKeys)
        const parts = this._deferredParts
        const verdicts = defs.map((d) => {
            const keys = intoKeys(d.load, d.id)
            const says = keys.map((k) => keySays(relation, k in state, state[k], sent[k]))
            const view = parts.view(d.id)
            return { id: d.id, keys, says, after: partAfter(relation, redraw, says, view?.status === 'loaded') }
        })
        super.applyFragment(fragment)
        const allKeys = verdicts.flatMap((v) => v.keys)
        if (relation === 'different') {
            // another record: nothing of the old one stays, typed or loaded — its parts load it again (a key the new
            // drawing doesn't load takes what the answer says: nothing else will)
            const loadsNow = new Set(partsOf(this.component).flatMap((d) => intoKeys(d.load, d.id)))
            const next = { ...this.state }
            allKeys.forEach((k) => { if (loadsNow.has(k)) delete next[k]; else if (k in state) next[k] = state[k]; else delete next[k] })
            this.forgetOwnKeys(allKeys)
            this.adoptOwnState(next)
            this._redrawn = true; this._noteAnswerDrew()
            this._nextDrawing = { keep: [], hold: [] }
            return
        }
        // an echo says nothing: what is here now (a load that landed, an edit) is newer than what was sent —
        // unless it is a redraw of a record not known to be the same, which may be another record
        const trustHere = relation === 'same' || !redraw
        let restored: Record<string, unknown> | undefined
        verdicts.forEach((v) => v.keys.forEach((k, i) => {
            if (trustHere && v.says[i] === 'nothing' && k in state && !sameValue(before[k], sent[k]) && !sameValue(this.state?.[k], before[k])) {
                restored = restored ?? { ...this.state }
                restored[k] = before[k]
            }
        }))
        if (restored) this.adoptOwnState(restored)
        const setKeys = verdicts.flatMap((v) => v.keys.filter((_, i) => v.says[i] === 'set'))
        if (redraw) {
            // the first load of the new drawing doesn't write what the answer set, nor an edit it said back
            // (not known to be the same record: only an edit the answer itself carries back, as sent)
            const heldEdits = verdicts.flatMap((v) => v.keys.filter((k, i) => v.says[i] === 'nothing' && edited.has(k)
                && (relation === 'same' || (k in state && !isDefaultValue(state[k]) && sameValue(state[k], before[k])))))
            if (relation !== 'same') {
                // maybe another record: an edit the answer didn't carry back is not defended over it
                const dropped = verdicts.flatMap((v) => v.keys).filter((k) => edited.has(k) && !heldEdits.includes(k))
                if (dropped.length) {
                    const next = { ...this.state }
                    dropped.forEach((k) => { if (k in state) next[k] = state[k]; else delete next[k] })
                    this.forgetOwnKeys(dropped)
                    this.adoptOwnState(next)
                }
            }
            this._redrawn = true; this._noteAnswerDrew()
            this._nextDrawing = {
                keep: verdicts.filter((v) => v.after === 'keep' || v.after === 'settle').map((v) => v.id),
                // (not known to be the same record: an answered value may be a field initializer of another object)
                hold: [...(relation === 'same' ? setKeys : []), ...heldEdits],
            }
            return
        }
        // a state answer: the same drawing goes on
        parts.setByAnswer(setKeys)
        parts.settledByAnswer(verdicts.filter((v) => v.after === 'settle').map((v) => v.id))
        parts.askAgain(verdicts.filter((v) => v.after === 'askAgain').map((v) => v.id))
    }

    /** A redraw is known to be the same record: `sameRecord: true`, or the same non-empty id before and after. */
    private _knownSame(fragment: UIFragment, state: Record<string, unknown>, sent: Record<string, unknown>): boolean {
        const said = (fragment as { sameRecord?: boolean }).sameRecord
        if (said !== undefined) return said
        const after = 'id' in state ? state.id : sent.id
        return !isDefaultValue(sent.id) && !isDefaultValue(after) && String(sent.id) === String(after)
    }

    /** Whether the parts start again: a redraw, another component, or another record (see `_binding`). */
    private _bindingChanged(changed: PropertyValues): { changed: boolean, sameRecord: boolean } {
        const record = recordKeyOf(this.state)
        const viewId = (this.component as { id?: string } | undefined)?.id
        // a record that gets its id when it is saved is the same record
        const otherRecord = this._bindingRecord != null && record != null && record !== this._bindingRecord
        const redrawn = this._redrawn || (changed.has('component') && viewId !== this._bindingViewId)
        this._redrawn = false
        // the parent binding another component has no sent state: the same non-empty id keeps what was loaded
        const sameRecord = record != null && record === this._bindingRecord
        if (record != null) this._bindingRecord = record
        this._bindingViewId = viewId
        return { changed: redrawn || otherRecord, sameRecord }
    }

    /** The page's parts, made again when the tree's parts changed or the binding did. */
    private _syncDeferredParts(rebind = false, keep: readonly string[] = [], hold: readonly string[] = []) {
        // A16: parts that can't be asked for (no id, a duplicate id) are drawn as their error and
        // block a save they would leave blank
        this._invalidParts = invalidPartsOf(this.component)
        const defs = partsOf(this.component)
        const signature = partsSignature(defs)
        if (!rebind && signature === this._partsSignature && (this._deferredParts || !defs.length)) return
        this._partsSignature = signature
        this._deferredParts?.dispose()
        this._deferredParts = undefined
        if (!defs.length) return
        this._deferredParts = webPartLoads({
            element: this,
            // the page's own handler: an event dispatched on itself would bubble past it, unclaimed
            request: (detail) => this.manageActionRequestedEvent(new CustomEvent('action-requested', {
                detail, bubbles: true, composed: true,
            })),
            state: () => this.state ?? {},
            baseline: () => this.formerState ?? {},
            data: () => this.data ?? {},
            apply: (state, baseline, written) => {
                this._stateOrigin = this._stateOrigin === 'user' || this._stateOrigin === 'server' ? this._stateOrigin : 'load'
                this.formerState = baseline
                // what a part loaded is this element's own: a parent re-bind does not drop it
                this.adoptLoadedState(written, state)
            },
            actionInFlight: () => {
                const now = Date.now()
                for (const [k, until] of this._actionsInFlight) if (until < now) this._actionsInFlight.delete(k)
                return this._actionsInFlight.size > 0
            },
            // the fields elsewhere that a part fills are drawn by this page: it redraws too
            onChange: () => { this._partWatchers.forEach((w) => w()); this.requestUpdate() },
        })
        this._partDefs = defs
        this._deferredParts.sync(defs)
        if (hold.length) this._deferredParts.holdForFirstLoad(hold)
        const keptIds = keep.filter((id) => defs.some((d) => d.id === id))
        if (keptIds.length) this._deferredParts.keepLoaded(keptIds)
        // after the page is painted: the parts that load then (two frames: painted, not just laid out)
        const parts = this._deferredParts
        const later = typeof requestAnimationFrame === 'function'
            ? (run: () => void) => requestAnimationFrame(() => requestAnimationFrame(run))
            : (run: () => void) => setTimeout(run)
        later(() => { if (this._deferredParts === parts && this.isConnected) parts.afterPaint() })
    }

    /**
     * The parts loaded in the old binding that a redraw of the same record still holds: its state
     * carries all their keys with a value (Java sends `null` for a key nobody filled, so a null
     * doesn't count: such a part is asked for again, once, for the new binding).
     */
    private _stillLoaded(sameRecord: boolean): string[] {
        const old = this._deferredParts
        if (!old || !sameRecord) return []
        const state = this.state ?? {}
        return old.loadedIds().filter((id) => {
            const def = this._partDefs.find((d) => d.id === id)
            return !!def && intoKeys(def.load, def.id).every((k) => state[k] !== null && state[k] !== undefined)
        })
    }

    private _partDefs: readonly { id: string, load: LoadDto, label?: string }[] = []

    deferredFieldWaits(fieldId: string): boolean {
        const parts = this._deferredParts
        if (!parts) return false
        return this._partDefs.some((d) => {
            if (!intoKeys(d.load, d.id).includes(fieldId)) return false
            const v = parts.view(d.id)
            return v?.status === 'pending' && !v.reloading
        })
    }

    invalidDeferredPart(id: string): string | undefined {
        return this._invalidParts.find((p) => p.id === id)?.message
    }

    /** The first editable part, here or in an island this save posts, that can't be asked for (A16). */
    private _invalidEditablePart(): InvalidPart | undefined {
        const views = [this, ...hostSaveIslandComponents(this)] as unknown as { _invalidParts?: InvalidPart[] }[]
        for (const v of views) {
            const hit = v._invalidParts?.find((p) => p.editable)
            if (hit) return hit
        }
        return undefined
    }

    deferredPartView(id: string): PartView | undefined {
        return this._deferredParts?.view(id)
    }

    watchDeferredParts(changed: () => void): () => void {
        this._partWatchers.add(changed)
        return () => this._partWatchers.delete(changed)
    }

    /** How many Retries were pressed on this view's parts (A20: a failure after one is said again). */
    private _partRetries = 0

    /** Pressed runs in flight here, per action: the form pressed from, and the person's edits when it left. */
    private _presses = new Map<string, { form: MateuComponent, edits: number, record: number, id: unknown, view: string | undefined }>()

    private _isPress(detail: Record<string, unknown>): boolean {
        return !detail._autoSave && !detail.background && !detail.fromOnLoad && !detail._load
            && (detail._origin as { kind?: string } | undefined)?.kind !== 'trigger'
    }

    private _pressStarts(detail: Record<string, unknown> & { actionId: string }) {
        if (!this._isPress(detail)) return
        const form = (detail._saveForm as MateuComponent | undefined) ?? this
        this._presses.set(detail.actionId, {
            form, edits: userEdits, record: form._record,
            id: (form.state as Record<string, unknown> | undefined)?.id,
            view: viewKeyOf(form.component as ServerSideComponent | undefined),
        })
    }

    /**
     * A press the double-submit guard dropped behind the same action's pressed run: one request, as always. If the
     * person typed since that run left, it says it was not sent — press again when the first ends; a plain double
     * click, or values only a load or a rule changed, say nothing.
     */
    private _pressDropped(detail: Record<string, unknown> & { actionId: string }) {
        if (!this._isPress(detail)) return
        const run = this._presses.get(detail.actionId)
        if (run && run.edits !== userEdits) this.notify(chromeText('pressAgainLater'))
    }

    /**
     * A pressed run ended. What the person typed while it ran is still unsaved: an answer that cleaned the form (its
     * MarkAsClean, a redraw) does not make leaving silent — the form is marked dirty again where it tracks it.
     */
    private _pressEnded(actionId: string) {
        const run = this._presses.get(actionId)
        if (!run) return
        this._presses.delete(actionId)
        if (run.edits === userEdits) return
        const form = run.form
        setTimeout(() => {
            if (!form.isConnected || !form.component?.confirmOnNavigationIfDirty) return
            // only for the record and view it was pressed on: an answer that brought another record shows that one as
            // the server sent it (a first save assigning the id is the same record)
            if (form._record !== run.record || viewKeyOf(form.component as ServerSideComponent | undefined) !== run.view
                || (!isDefaultValue(run.id) && String(run.id) !== String((form.state as Record<string, unknown> | undefined)?.id))) return
            form.dispatchEvent(new CustomEvent('dirty', { detail: { reason: 'typed-while-it-ran' }, bubbles: true, composed: true }))
        })
    }

    /** Saves of a form in flight, per action, from when the request left until its outcome (or a ceiling). */
    private _saveRuns = new Map<string, { form: MateuComponent, autoSave: boolean, afterFailure: boolean, text: string, ceiling: ReturnType<typeof setTimeout> }>()
    /** Saves waiting for the run of their action, in the order they came: one per form. */
    private _saveTurns: SaveTurn[] = []
    /** What the last save of each form that left was sent with (`formText`), and whether it failed. */
    private _saveSent = new WeakMap<MateuComponent, { text: string, failed: boolean }>()

    private _saveBusy(actionId: string): boolean {
        return this._saveRuns.has(actionId) || pendingActions.isPending(pendingKey(this.id, actionId))
    }

    /**
     * A save of a form (past its gate) while a run of the same action is in flight here: an AutoSave waits its turn —
     * one per form — and goes when that run ends, with what the form holds then; a pressed Save waits behind an
     * AutoSave only (it takes the place of that form's waiting AutoSave). True when it waits (nothing is sent now).
     */
    private _saveTurn(detail: SaveDetail, origin: Element | undefined): boolean {
        const form = detail._saveForm
        if (!form || !this._saveBusy(detail.actionId)) return false
        const run = this._saveRuns.get(detail.actionId)
        const pressed = !detail._autoSave
        // a press behind another pressed run (a second click on Create, Pay pressed again): the double-submit guard
        // decides, as always — one request; the client can't know that sending it twice is safe (`_pressDropped`
        // says it when the person typed since the first). Only an AutoSave in flight is waited behind.
        if (pressed && (!run || !run.autoSave)) return false
        const others = this._saveTurns.filter((t) => t.actionId === detail.actionId && t.form === form)
        // a pressed Save waiting already sends what the form holds at its turn: an AutoSave adds nothing
        if (!pressed && others.some((t) => t.pressed)) return true
        const holders = [form, this].filter((h, i, all) => all.indexOf(h) === i)
        const control = pressed ? decorable(origin) : undefined
        if (control) markPending(control, {})
        others.forEach((t) => {
            if (t.control) clearPending(t.control)
            // this one goes in its place: a flow waiting for it ends
            flowTokenOf(t.detail)?.settle('cancelled')
        })
        const turn: SaveTurn = {
            actionId: detail.actionId, form, holders, pressed, control, detail,
            records: holders.map((h) => h._record),
            view: viewKeyOf(this.component as ServerSideComponent | undefined),
            id: (form.state as Record<string, unknown> | undefined)?.id,
        }
        const i = this._saveTurns.findIndex((t) => others.includes(t))
        this._saveTurns = this._saveTurns.filter((t) => !others.includes(t))
        if (i >= 0) this._saveTurns.splice(Math.min(i, this._saveTurns.length), 0, turn)
        else this._saveTurns.push(turn)
        return true
    }

    /** The request of a save of a form leaves now: its run starts. True when it is one. */
    private _saveRunStarts(detail: SaveDetail, action: { sse?: boolean, timeoutMillis?: number } | undefined): boolean {
        const form = detail._saveForm
        if (!form) return false
        const text = formText(form)
        this._saveSent.set(form, { text, failed: false })
        const previous = this._saveRuns.get(detail.actionId)
        if (previous) clearTimeout(previous.ceiling)
        // no outcome past its ceiling (the transport's 60 s, or the action's own longer timeout, plus 5 s): the run is
        // given up, and what waits behind it goes on. A stream (`sse`) has none here: it ends with its outcome, or the
        // guard's own safety valve
        const ceilingMs = Math.max(action?.timeoutMillis ?? 0, NO_ID_WAIT_CEILING_MS) + 5_000
        const ceiling: ReturnType<typeof setTimeout> = action?.sse ? (undefined as never) : setTimeout(() => {
            if (this._saveRuns.get(detail.actionId)?.ceiling !== ceiling) return
            this._releasePending(detail.actionId)
            this._saveRunEnded(detail.actionId, 'failed')
        }, ceilingMs)
        this._saveRuns.set(detail.actionId, { form, autoSave: !!detail._autoSave, afterFailure: !!detail._afterFailure, text, ceiling })
        return true
    }

    /**
     * A run of `actionId` ended here. A failed save of a form is noted: the newer text of that form is sent once
     * after it; if that one fails too (`afterFailure`), the AutoSaves waiting for that form are dropped — the error
     * was said; the next edit or a pressed Save tries again. Then the next save waiting goes.
     */
    private _saveRunEnded(actionId: string, outcome: 'ok' | 'failed') {
        const run = this._saveRuns.get(actionId)
        if (run) {
            clearTimeout(run.ceiling)
            this._saveRuns.delete(actionId)
            if (outcome === 'failed') {
                this._saveSent.set(run.form, { text: run.text, failed: true })
                if (run.afterFailure) this._saveTurns = this._saveTurns.filter((t) => !(t.actionId === actionId && t.form === run.form && !t.pressed))
            }
        }
        queueMicrotask(() => this._saveNext(actionId))
    }

    /** The saves waiting for `actionId` go, one per free turn, while nothing of that action runs. */
    private _saveNext(actionId: string) {
        while (this.isConnected && !this._saveBusy(actionId)) {
            const i = this._saveTurns.findIndex((t) => t.actionId === actionId)
            if (i < 0) return
            const [t] = this._saveTurns.splice(i, 1)
            if (t.control) clearPending(t.control)
            const moved = t.holders.some((h, k) => t.records[k] !== h._record || !h.isConnected)
                || viewKeyOf(this.component as ServerSideComponent | undefined) !== t.view
                // (an id it had, now another: a first save assigning the id is the same record)
                || (!isDefaultValue(t.id) && String(t.id) !== String((t.form.state as Record<string, unknown> | undefined)?.id))
            if (moved) {
                // the record or the view changed while it waited: a pressed Save says it was not sent
                if (t.pressed) this.notify(chromeText('pressNotSent'))
                flowTokenOf(t.detail)?.settle('cancelled')
                continue
            }
            const sent = this._saveSent.get(t.form)
            if (!t.pressed && sent && sent.text === formText(t.form)) continue // nothing changed since it was sent
            const form = t.form
            const parameters = form !== this && t.detail.parameters?.initiatorState
                ? { ...t.detail.parameters, initiatorState: heldBy(form, form.state) }
                : t.detail.parameters
            const { _partsGated: _p, _saveForm: _f, ...rest } = t.detail
            void _p; void _f
            this.manageActionRequestedEvent(new CustomEvent('action-requested', {
                detail: {
                    ...rest, parameters, _initiatorElement: form, _originElement: t.control ?? this,
                    // (newer text after a failed AutoSave: sent once; if it fails too, the AutoSaves stop)
                    _afterFailure: !t.pressed && !!sent?.failed,
                },
                bubbles: true, composed: true,
            }))
        }
    }

    private _autoSaveIsGated(key: { actionId: string, form: MateuComponent }): boolean {
        return this._autoSaveGated.some((k) => k.actionId === key.actionId && k.form === key.form)
    }

    /**
     * An AutoSave the parts gate refused (A20). It is not sent — a record without some of its values could lose
     * data — but it is not forgotten either: the notice is shown once per failure (the part keeps its error and
     * Retry), and the save runs again by itself, with what the form holds then, once the parts are there. A
     * Retry that fails again runs it too, so that the notice is said again.
     */
    private _autoSaveRefused(key: { actionId: string, form: MateuComponent }, text: string,
                             detail: Record<string, unknown> & { actionId: string, parameters?: Record<string, unknown> }, holders: MateuComponent[],
                             gate?: Extract<SaveGate, { kind: 'refuse' }>) {
        // the record each holder shows (`_record`: a redraw of the same record keeps it) and the view
        const bindings = holders.map((h) => h._record)
        const view = viewKeyOf(this.component as ServerSideComponent | undefined)
        let entry = this._autoSaveRetries.find((r) => r.actionId === key.actionId && r.form === key.form)
        // one left by another record or view is not this one's: its notice was about that record
        if (entry && (entry.bindings.join() !== bindings.join() || entry.view !== view)) { this._dropAutoSaveRetry(entry); entry = undefined }
        if (!entry || entry.text !== text) this.notify(text)
        const gateNow = () => gateOfAll(holders.flatMap((h) => h._gatedParts())).kind
        // the Retries pressed on these forms' parts: a failure after one is a new failure
        const retriesNow = () => holders.reduce((sum, h) => sum + h._partRetries, 0)
        const again = () => {
            const gone = holders.some((h, i) => bindings[i] !== h._record || !h.isConnected)
                || viewKeyOf(this.component as ServerSideComponent | undefined) !== view
            if (gone) { this._dropAutoSaveRetry(entry!); return }
            const form = key.form
            const parameters = form !== this && detail.parameters?.initiatorState
                ? { ...detail.parameters, initiatorState: heldBy(form, form.state) }
                : detail.parameters
            const { _partsGated: _p, ...rest } = detail as Record<string, unknown>
            void _p
            this.manageActionRequestedEvent(new CustomEvent('action-requested', {
                detail: { ...rest, parameters, _initiatorElement: form, _originElement: this, _autoSave: true },
                bubbles: true, composed: true,
            }))
        }
        if (!entry) {
            const watch = () => {
                const e = entry!
                const now = gateNow()
                const was = e.last
                const retries = retriesNow()
                const retried = retries !== e.retries
                e.last = now
                if (now === was && !(now === 'refuse' && retried)) return
                // out of the error, or a Retry since (its pending may not have been seen): a new failure is said again
                if (now !== 'refuse' || retried) e.text = undefined
                // the parts are there, or a Retry failed again: run it (once per change, after this tick)
                if (now === 'go' || (now === 'refuse' && (was !== 'refuse' || retried))) {
                    e.retries = retries
                    const run = e.again
                    if (run) queueMicrotask(() => { if (this._autoSaveRetries.includes(e)) run() })
                }
            }
            const unwatchers = holders.map((h) => h.watchDeferredParts(watch))
            const created: AutoSaveRetry = { actionId: key.actionId, form: key.form, bindings, view, retries: retriesNow(), unwatch: () => unwatchers.forEach((u) => u()), last: 'refuse', holders }
            entry = created
            this._autoSaveRetries.push(created)
            holders.forEach((h) => h._autoSaveRefusals.add(created))
        }
        const current: AutoSaveRetry = entry
        // a part the user may not see (403): the form says in its place that nothing is being saved, while that holds
        const notSaving = gate?.reason === 'refused' ? gate.id : undefined
        if (current.notSaving !== notSaving) {
            current.notSaving = notSaving
            holders.forEach((h) => h.requestUpdate())
        }
        current.text = text
        current.last = gateNow()
        current.retries = retriesNow()
        current.again = again
    }

    private _dropAutoSaveRetry(entry: AutoSaveRetry) {
        entry.unwatch()
        this._autoSaveRetries = this._autoSaveRetries.filter((r) => r !== entry)
        entry.holders.forEach((h) => { h._autoSaveRefusals.delete(entry); if (entry.notSaving) h.requestUpdate() })
    }

    /**
     * What a part says in its place while an AutoSave of its form is refused because of it (A20: a part the user
     * may not see) — "… so your changes aren't being saved." — else undefined. Only for the record it was refused on.
     */
    deferredPartNotSaving(id: string): string | undefined {
        for (const r of this._autoSaveRefusals) {
            if (r.notSaving !== id) continue
            if (r.holders.some((h, i) => r.bindings[i] !== h._record || !h.isConnected)
                || r.view !== viewKeyOf(this.component as ServerSideComponent | undefined)) continue
            return chromeTextf('partNotSaving', { label: this._partLabel(id) || id })
        }
        return undefined
    }

    /** A save of `form` passed the parts gate: its refused AutoSaves (all, or only `actionId`'s) are done. */
    private _autoSaveSettled(form: MateuComponent, actionId?: string) {
        this._autoSaveRetries
            .filter((r) => r.form === form && (actionId === undefined || r.actionId === actionId))
            .forEach((r) => this._dropAutoSaveRetry(r))
    }

    retryDeferredPart(id: string) {
        this._partRetries++
        this._deferredParts?.retry(id)
    }

    shownDeferredPart(id: string) {
        this._deferredParts?.shown(id)
    }

    /** A stale part's Reload: the page is out of date, so it is opened again — asking first when it has unsaved edits. */
    reloadStalePage() {
        if (!dirtyGuard.confirmLeave(() => this.reloadStalePage())) return
        window.location.reload()
    }

    /**
     * How an ordinary action's run is told it ended: counted in flight until then (a load's rerun
     * waits for it), and a load's own run tells its part. Counted for at most the fetch timeout, so
     * a run that never settles cannot hold reruns forever.
     */
    private _settleOf(detail: { actionId?: string, _load?: string, _loadSettle?: (outcome: string, answer?: { status?: number }) => void },
        settle: FlowToken['settle'] | undefined): SettleAction | undefined {
        if (detail._load) {
            return (outcome, answer) => { settle?.(outcome, answer); detail._loadSettle?.(outcome, answer) }
        }
        if (!this._deferredParts || detail.actionId === '__restfetch__') return settle
        const seq = ++this._actionSeq
        this._actionsInFlight.set(seq, Date.now() + FETCH_TIMEOUT_MS)
        return (outcome, answer) => {
            settle?.(outcome, answer)
            if (this._actionsInFlight.delete(seq)) this._deferredParts?.actionsSettled()
        }
    }

    /** The parts that gate this component's save: its own, and those of the islands it posts. */
    private _gatedParts(): DeferredParts[] {
        const islands = hostSaveIslandComponents(this)
            .map((c) => (c as unknown as { _deferredParts?: DeferredParts })._deferredParts)
        return [this._deferredParts, ...islands].filter((p): p is DeferredParts => !!p)
    }

    /** What a part is called (its label), here or in an island this save posts. */
    private _partLabel(id: string): string {
        const views = [this, ...hostSaveIslandComponents(this)] as unknown as { _partDefs?: readonly { id: string, label?: string }[] }[]
        for (const v of views) {
            const hit = v._partDefs?.find((d) => d.id === id)
            if (hit) return hit.label ?? ''
        }
        return ''
    }

    /** What a refused save says. */
    private _partGateText(gate: Extract<SaveGate, { kind: 'refuse' }>): string {
        if (gate.reason === 'stale') return chromeText('partStale')
        return chromeTextf(gate.reason === 'refused' ? 'partSaveNotAvailable' : 'partSaveRefused', { label: gate.label })
    }

    protected willUpdate(changed: PropertyValues) {
        // (what was bound is read before the element defends its own values against an older copy, below)
        const binding = this._bindingChanged(changed)
        // what is to be drawn is the answer's own drawing only if nothing else was bound over it since
        const drew = this._answerDrew
        const byAnswer = binding.changed && !!drew && drew.component === this.component && drew.state === this.state
        if (binding.changed) this._answerDrew = undefined
        // a re-bind no answer drew (the parent, a move in the page): another record unless the same one is known —
        // what was typed or loaded into the old record's part keys is not defended over it
        // (an answer that drew something else in between: the same id as before it says nothing about the record now)
        const sameRecord = binding.sameRecord && !(binding.changed && drew && !byAnswer)
        const anotherRecord = binding.changed && !byAnswer && !sameRecord
        if (anotherRecord) {
            this._record++
            this.forgetOwnKeys([...new Set([...this._partDefs, ...partsOf(this.component)].flatMap((d) => intoKeys(d.load, d.id)))])
        }
        super.willUpdate(changed)
        // the parts are known before the tree is drawn, so each is drawn as a part from the start
        if (binding.changed) {
            this._binding++
            const drawing = byAnswer ? this._nextDrawing : undefined
            this._nextDrawing = undefined
            this._syncDeferredParts(true, drawing ? drawing.keep : this._stillLoaded(sameRecord), drawing?.hold ?? [])
        } else if (changed.has('component')) this._syncDeferredParts()
        // The value rules settle BEFORE the render: whatever they write to state/data joins this
        // same update instead of scheduling another one (it used to be done in updated()).
        if (changed.has('state') && hasEntries(this.state)) {
            this._pendingRuleEffects = this._settleRuleValues()
        }
    }

    /** The route's data load, waiting for the route scope (see the `__restdata__` branch). */
    private _restDataWaitingForRoute: (() => void) | undefined = undefined

    /** The wizard step on screen, to notice when an answer brings another. */
    private _wizardStep?: string

    protected updated(_changedProperties: PropertyValues) {
        super.updated(_changedProperties);
        if (this._restDataWaitingForRoute && _changedProperties.has('data') && hasRouteScope(this.data)) {
            const load = this._restDataWaitingForRoute
            this._restDataWaitingForRoute = undefined
            load()
        }
        // ...and the effects after it, when the elements they touch are in the DOM.
        const effects = this._pendingRuleEffects
        this._pendingRuleEffects = undefined
        if (effects) this._runRuleEffects(effects)
        // on any update: an answer writes the new step into the tree already on screen
        const step = wizardStepOf(this.component, this.state)
        if (step && this._wizardStep && step.key !== this._wizardStep) goToStep(this, step)
        this._wizardStep = step?.key
        if (_changedProperties.has('component')) {
            this.toggleAttribute('data-own-heading', opensWithOwnHeading(this.component as never)
                && !embeddingChromeOf(this) && !insideIsland(this))
            // Apply the component's sizing intent (coherence-plan #8) to this host element.
            applySizing(this as unknown as SizableHost, (this.component as { sizing?: string })?.sizing)
            this.formerState = {...this.state}
            // A fresh (or reloaded) tracked form starts clean. Tying the reset to
            // the same lifecycle that rebuilds formerState makes dirty-state reset
            // reliable instead of depending on the backend sending MarkAsClean.
            if (this.component?.confirmOnNavigationIfDirty) {
                // reason 'load': cleans only the scope this form lives in (the page, or the
                // dialog/drawer holding it) — see dirtyGuard._onClean
                this.dispatchEvent(new CustomEvent('clean', {
                    detail: { reason: 'load' },
                    bubbles: true,
                    composed: true
                }))
            }
            setTimeout(() => this.triggerOnLoad())
        } else if (_changedProperties.has('state') && this._deferredParts) {
            const origin = this._stateOrigin ?? 'server'
            this._stateOrigin = undefined
            this._deferredParts.stateChanged(origin)
        }
    }

    closeModalRequestedListener: EventListenerOrEventListenerObject = (e: Event) => {
        e.preventDefault()
        e.stopPropagation()
        if (e instanceof CustomEvent) {
            this.closeModal()
        }
    }

    resetFilters: EventListenerOrEventListenerObject = (e: Event) => {
        e.preventDefault()
        e.stopPropagation()
        if (e instanceof CustomEvent) {
            const detail = e.detail as {
                fieldIds: string[]
            }
            const resetedFilters = {} as Record<any, any>
            detail.fieldIds.forEach(fieldId => {resetedFilters[fieldId] = undefined})
            resetedFilters['searchText'] = undefined
            this.state = {...this.state, ...resetedFilters}
        }
    }

    dataChangedListener: EventListenerOrEventListenerObject = (e: Event) => {
        e.preventDefault()
        e.stopPropagation()
        if (e instanceof CustomEvent) {
            const detail = e.detail as {
                value: any,
                key: string
            }
            const change = {} as any
            change[detail.key] = detail.value
            if (e.type == 'data-changed') {
                this.data = {...this.data, ...change}
            }
        }
    }

    valueChangedListener: EventListenerOrEventListenerObject = (e: Event) => {
        e.preventDefault()
        e.stopPropagation()
        if (e instanceof CustomEvent) {
            const detail = e.detail as {
                value: any,
                fieldId: string,
                seed?: boolean,
                // a seed that REPLACES the key's value (a MatrixGrid's `<id>_selection`): still
                // never dirty, but a later seed is not ignored like a field's default would be
                replace?: boolean
            }
            if (e.type == 'value-changed' && detail.seed) {
                if (detail.replace && this.state && detail.fieldId in this.state) {
                    this.adoptEditedState(detail.fieldId, { ...this.state, [detail.fieldId]: detail.value })
                } else {
                    this.seedFieldValue(detail.fieldId, detail.value)
                }
                this.formerState = { ...this.formerState, [detail.fieldId]: detail.value }
                return
            }
            if (e.type == 'value-changed') {
                // the user's own edit: a part's late answer never overwrites it
                userEdits++
                this._deferredParts?.userEdited([detail.fieldId])
                this._stateOrigin = 'user'
                const newState = {...this.state}
                newState[detail.fieldId] = detail.value
                // Through the base class, so it can tell this edit apart from the parent re-binding
                // `.state` with its older copy and paint the pre-edit value — see
                // ComponentElement._keepEditedFieldValues.
                this.adoptEditedState(detail.fieldId, newState)
                this.forgetRefusals(detail.fieldId)

                // Once a submit has been refused, the errors follow the user's typing: a field the
                // user fixes stops showing its error AS they fix it. Left until the field lost focus,
                // the error vanished in the middle of the click on the submit button — the blur
                // removed the message, the button jumped up under the pointer, and the click that
                // should have submitted the fixed form landed on nothing.
                if (this.data?._valid === false) {
                    this.checkValidations()
                }

                if ((this.state[detail.fieldId] || this.formerState[detail.fieldId])  && this.state[detail.fieldId] != this.formerState[detail.fieldId]) {
                    if (this.component?.confirmOnNavigationIfDirty) {
                        this.dispatchEvent(new CustomEvent('dirty', {
                            detail: (e as CustomEvent).detail,
                            bubbles: true,
                            composed: true
                        }))
                    }
                }

                const serverSideComponent = this.component as ServerSideComponent

                serverSideComponent.triggers?.filter(trigger => trigger.type == TriggerType.OnValueChange)
                    .filter(trigger => !trigger.propertyName || detail.fieldId == trigger.propertyName)
                    .forEach(trigger => {
                        if (!trigger.condition || this._evalExpr(trigger.condition)) {
                            this.manageActionRequestedEvent(new CustomEvent('action-requested', {
                                detail: {
                                    actionId: trigger.actionId,
                                    _origin: { kind: 'trigger', fieldId: detail.fieldId }
                                },
                                bubbles: true,
                                composed: true
                            }))
                        }
                    })

                serverSideComponent.triggers?.filter(trigger => trigger.type == TriggerType.AutoSave)
                    .forEach(trigger => {
                        const timerId = trigger.actionId
                        const existing = this._autoSaveTimers.get(timerId)
                        if (existing !== undefined) clearTimeout(existing)
                        // The save is of the view the user was typing in. Lit reuses this element
                        // across a route change, and the timer used to fire on whatever view held
                        // it by then: the NEXT screen's `save` ran, unasked, with that screen's
                        // type and state. A form that left the page fires nothing either.
                        const view = viewKeyOf(serverSideComponent)
                        this._autoSaveTimers.set(timerId, setTimeout(() => {
                            this._autoSaveTimers.delete(timerId)
                            if (!this.isConnected
                                || viewKeyOf(this.component as ServerSideComponent | undefined) !== view) return
                            this.manageActionRequestedEvent(new CustomEvent('action-requested', {
                                // (`_autoSave`: it goes through the parts gate like a Save — A20)
                                detail: { actionId: trigger.actionId, _origin: { kind: 'trigger' }, _autoSave: true },
                                bubbles: true,
                                composed: true
                            }))
                        }, trigger.debounceMillis ?? 800))
                    })

                /*
                this.onChange()
                 */
            }
        }
    }

    /**
     * The server accepted these edits of a matrix grid, which this component's state carried: they are pending no more,
     * nor an unsaved change. An answer without the page leaves the grid as it was: it shows them as its own.
     */
    matrixEditsAccepted = (accepted: Record<string, unknown>, redrawn: boolean) => {
        for (const [key, edits] of Object.entries(accepted)) {
            const left = withoutAccepted(this.state?.[key], edits)
            if (left === this.state?.[key]) continue
            this.adoptEditedState(key, { ...this.state, [key]: left })
            this.formerState = { ...this.formerState, [key]: left }
        }
        if (!redrawn) {
            showAcceptedValues(this.component, accepted)
            this.requestUpdate()
        }
    }

    /**
     * A bound dialog/drawer this component owns was applied (boundOverlay.ts): its values land in
     * this state as if the user had typed them into the fields bound to those keys — kept through a
     * parent re-bind, carried by the next request — and the page holds unsaved changes until its
     * own Save. Marked dirty whatever the form tracks: the user just changed the record.
     */
    applyBoundValues = (values: Record<string, unknown>) => {
        const keys = Object.keys(values)
        if (keys.length === 0) return
        const next = { ...this.state, ...values }
        keys.forEach(key => this.adoptEditedState(key, next))
        if (this.data?._valid === false) {
            this.checkValidations()
        }
        this.dispatchEvent(new CustomEvent('dirty', {
            detail: { fieldIds: keys },
            bubbles: true,
            composed: true
        }))
    }

    /** An input's text can be read again, maybe as the value the state already had: its error goes. */
    inputReadableListener = (e: Event) => {
        e.stopPropagation()
        if (this.data?._valid === false) {
            this.checkValidations()
            return
        }
        const errors = { ...((this.data?.errors ?? {}) as Record<string, string[]>) }
        const fieldId = (e as CustomEvent<{ fieldId: string }>).detail.fieldId
        if (!errors[fieldId]) return
        delete errors[fieldId]
        this.data = { ...this.data, errors }
    }

    actionRequestedListener: EventListenerOrEventListenerObject = (e: Event) => {
        e.preventDefault()
        e.stopPropagation()
        if (e instanceof CustomEvent) {
            this.manageActionRequestedEvent(e)
        }
    }

    /**
     * True when a mateu-component ABOVE this one advertises the action (the owner-first rule: the
     * enclosing page's own action wins over the catalogue). Walks the composed tree, crossing shadow
     * boundaries through their hosts.
     */
    ancestorClaims = (actionId: string): boolean => {
        let node: Node | null = this.parentNode ?? null
        while (node) {
            if (node instanceof ShadowRoot) {
                node = node.host
                continue
            }
            if ((node as Element).localName === 'mateu-component') {
                const actions = ((node as unknown as { component?: ServerSideComponent }).component)?.actions
                if (actions?.some(a => a.id == actionId
                    || (a.id.endsWith('*') && actionId.startsWith(a.id.slice(0, -1))))) return true
            }
            node = node.parentNode
        }
        return false
    }

    manageActionRequestedEvent = (e: CustomEvent) => {
        const detail = e.detail as {
            actionId: string,
            parameters: Record<string, unknown>,
            callback: (() => void) | undefined,
            callbackonly: boolean,
            initiatorComponentId: string,
            callbackToken: string,
            // A trigger (OnLoad/OnSuccess) can force the call to run as a silent background refresh
            // even when the action itself is not declared background — a status poll wants no veil.
            background?: boolean,
            /** set by what is not the user asking: a trigger, a subscribed event, the server */
            _origin?: { kind: string },
            _originElement?: Element,
            // set by the shell for an id IT declares: the catalogue must not answer it (owner first)
            skipCatalogue?: boolean
            // an id the SERVER named in an answer to this component (an undoable toast's undo, a
            // returned ConfirmDialog's buttons): it belongs to this component's server side even
            // when the component never advertised it, since it did not exist when it rendered
            serverNamed?: boolean
            // the leave question (unsaved changes) was already asked for this action
            _leaveChecked?: boolean
            /** an action-tree item already asked its own `confirm` (actionBar.ts runActionItem) */
            _confirmed?: boolean
        }
        // The control the user pressed, so the busy state can be shown ON it. An action that
        // bubbles up to an ancestor component carries the original control in the detail —
        // without that, the re-dispatch would report this component as the origin and the busy
        // state would land on the whole subtree instead of the button.
        const origin = detail?._originElement ?? originOf(e)
        if (e.type == 'action-requested') {
            e.preventDefault()
            e.stopPropagation()

            // A listing toolbar action (e.g. a bulk delete) carries the crud's current row selection.
            // Absorb it into this component's state BEFORE the rowsSelectedRequired gate, the bulk
            // restAction and resolveComponentState run — the crud tracks selection in its own,
            // detached state, so without this the gate wrongly reports "select some rows" and the
            // server would receive an empty selection.
            if (Array.isArray((detail.parameters as any)?.crud_selected_items)) {
                this.state = { ...this.state, crud_selected_items: (detail.parameters as any).crud_selected_items }
            }

            const serverSideComponent = this.component as ServerSideComponent
            // the EXACT action wins over a wildcard: an sse/background/confirmation flag on the
            // declared action must not be shadowed by a catch-all '*' listed before it
            const action = serverSideComponent.actions?.find(action => action.id == detail.actionId)
                ?? serverSideComponent.actions?.find(action =>
                    action.id.endsWith('*') && detail.actionId.startsWith(action.id.slice(0, -1)))
                // OWNER FIRST, then the app's ACTION catalogue: an id no component on the way up
                // declares runs the catalogue's flow / REST call here, as if this page owned it.
                ?? (detail.skipCatalogue || this.ancestorClaims(detail.actionId)
                    ? undefined
                    : getCatalogueAction(detail.actionId))
                // the server named it in its answer to THIS component (see `serverNamed`): run it
                // here — before, the undo of an undoable toast and the buttons of a returned
                // ConfirmDialog bubbled out unclaimed and were lost
                // (and so are the buttons of a dialog or drawer it answered with: they did not exist either
                // when the page said what it handles)
                ?? ((detail.serverNamed || pressedInOverlayOf(this, e)) && detail.actionId && !this.ancestorClaims(detail.actionId)
                    ? { id: detail.actionId } as Action
                    : undefined)

            // a flow waiting for this action (flowHost.ts): settled once, however the run ends
            const flow = flowTokenOf(detail)
            if (action) {
                if (flow) flow.claimed = true

                // A record without identity (a new one before its first save, a page without an id) on a page with
                // load parts: while an action sent from it waits, the next one waits for it to end. Its answer may
                // be the id a first save assigns, and a redraw sent in between would make it another record's to
                // the client (dropped: the next Save would create the record twice). Part loads and reads don't wait.
                if (this._waitsForNoIdentity(detail.actionId, action, detail as { _load?: string })) {
                    if (this._noIdQueue.some((q) => q.actionId === detail.actionId)) { flow?.settle('cancelled'); return }
                    detail._originElement = origin
                    // (the pressed control shows the wait from now on: the press was heard)
                    const control = decorable(origin)
                    markPending(control, {})
                    // the inner form a bubbled press came from: what it holds when the press's turn comes is sent
                    const carriedFrom = (detail as { _initiatorElement?: MateuComponent })._initiatorElement ?? _pendingInitiatorComponent
                    const initiator = carriedFrom && carriedFrom !== this ? carriedFrom : undefined
                    this._waitForNoIdentity(detail.actionId,
                        () => {
                            clearPending(control)
                            if (initiator && !initiator.isConnected) { flow?.settle('cancelled'); return false }
                            const again = initiator
                                ? { ...detail, _initiatorElement: initiator, parameters: { ...detail.parameters, initiatorState: heldBy(initiator, initiator.state) } }
                                : detail
                            this.manageActionRequestedEvent(new CustomEvent('action-requested', { detail: again, bubbles: true, composed: true }))
                            return true
                        },
                        () => { clearPending(control); flow?.settle('cancelled') })
                    return
                }

                // A leave action (Cancel, back to the list…) on a screen with unsaved changes asks
                // first, like a menu click or the browser's back button; "stay" sends nothing.
                // Asked once, by the component that runs it: confirming clears the flag.
                // A wizard's Back steps inside the screen: its owner advertises `next`.
                // The conflict dialog's Reload already said it drops the edits: no second question.
                // Pressed inside a dialog/drawer (the crud drawer's Cancel bubbles here from its
                // form), it leaves THAT overlay: ask about the overlay's own edits only.
                if (!detail._leaveChecked
                    && isLeaveAction(detail.actionId, serverSideComponent.actions?.map(a => a.id) ?? [])
                    && !isConflictDialogAnswer(detail.parameters)) {
                    const overlay = enclosingOverlay(origin)
                    // a bubbling leave action must not be asked about again by the ancestor
                    detail._leaveChecked = true
                    detail._originElement = origin
                    const carriedFrom = (detail as { _initiatorElement?: MateuComponent })._initiatorElement ?? _pendingInitiatorComponent
                    const leave = () => this.manageActionRequestedEvent(new CustomEvent('action-requested', {
                        detail: carriedFrom && carriedFrom !== this ? { ...detail, _initiatorElement: carriedFrom } : detail,
                        bubbles: true, composed: true,
                    }))
                    const stay = () => flow?.settle('cancelled')
                    if (!(overlay ? dirtyGuard.confirmDiscard(overlay, leave, stay) : dirtyGuard.confirmLeave(leave, stay))) return
                }

                // What the user asks for waits while a matrix grid of this page holds a value it refuses: a save
                // would go without it and say it went well. Leaving, and what the page does by itself, go on.
                if (!detail._origin && !(detail.background ?? action.background) && !isLocalRequest(detail.actionId)
                    && !isLeaveAction(detail.actionId, serverSideComponent.actions?.map(a => a.id) ?? [])) {
                    const refused = refusedValueIn(this)
                    if (refused) {
                        // the grid says it in its place too, but it may be in a tab that is not shown
                        this.notify(refused)
                        flow?.settle('error')
                        return
                    }
                }

                if (action && action.rowsSelectedRequired) {
                    if (!this.state['crud_selected_items'] || this.state['crud_selected_items'].length == 0) {
                        this.notify(chromeText('selectRowsFirst'))
                        flow?.settle('error')
                        return
                    }
                }

                // a save that skips the validations (a wizard's "save draft") still cannot save an
                // amount other than the one on screen; only that is checked
                if (action && !action.validationRequired && /^save/.test(detail.actionId)
                    && detail._origin?.kind !== 'trigger') {
                    const initiatorComponent = _pendingInitiatorComponent ?? this
                    if (initiatorComponent.showServiceFieldErrors(unreadableInputsOf(initiatorComponent))) {
                        _pendingInitiatorComponent = null
                        flow?.settle('error')
                        return
                    }
                }

                // an action LOAD (`_load`: a part filled by the page's own action) is not a save: the
                // form isn't validated for it, nor gated on its parts (it would wait for itself)
                // An AutoSave is a save of the form even when its action is not validated (Java's
                // `@AutoSave` adds a bare `*`): it waits for the parts like one, and validates
                // only what its action asks to (A20)
                const autoSave = !!(detail as { _autoSave?: boolean })._autoSave
                // the form a save is of (the turns of saves below: what it sends, and after what)
                let saveForm: MateuComponent | undefined
                if (action && (action.validationRequired || autoSave) && !(detail as { _load?: string })._load) {
                    // the form the button lives on: remembered while the action bubbles, and carried
                    // by a save that waited for parts (the bubble is over when it is sent again)
                    const carried = (detail as { _initiatorElement?: MateuComponent })._initiatorElement
                    const initiatorComponent = (carried?.isConnected ? carried : undefined) ?? _pendingInitiatorComponent ?? this
                    saveForm = initiatorComponent
                    _pendingInitiatorComponent = null
                    // the parts that load after the page: a save never sends what one of them
                    // could not load (an idle one is asked for now, a pending one waited for)
                    // …its own and those of the islands this save posts (A9: the same walk)
                    // …and those of the form the button lives on, when the action bubbled up here
                    const holders: MateuComponent[] = initiatorComponent === this ? [this] : [initiatorComponent, this]
                    // one AutoSave of a form waiting for the parts is enough: it sends what the form
                    // holds when the parts are there, so a later tick adds nothing (per action AND form:
                    // two inner forms auto-saving an action of their page each wait for their own)
                    const gatedKey = { actionId: detail.actionId, form: initiatorComponent }
                    if (autoSave && !(detail as { _partsGated?: number })._partsGated && this._autoSaveIsGated(gatedKey)) {
                        flow?.settle('cancelled')
                        return
                    }
                    // what refuses a save: an AutoSave says it once per failure and runs again by itself
                    // when its parts are there (A20); a Save the user pressed always says it
                    const refuse = (text: string, gate?: Extract<SaveGate, { kind: 'refuse' }>) => {
                        if (autoSave) this._autoSaveRefused(gatedKey, text, detail, holders, gate)
                        else this.notify(text)
                        flow?.settle('error')
                    }
                    const invalid = holders.map((h) => h._invalidEditablePart()).find((i) => !!i)
                    if (invalid) {
                        refuse(invalid.label ? `${invalid.label}: ${invalid.message}` : invalid.message)
                        return
                    }
                    // checked again on every pass: a reload can start while the save waited
                    const gated = holders.flatMap((h) => h._gatedParts())
                    const passes = (detail as { _partsGated?: number })._partsGated ?? 0
                    if (gated.length) {
                        const gate = gateOfAll(gated)
                        if (gate.kind === 'refuse') {
                            refuse(this._partGateText(gate), gate)
                            return
                        }
                        if (gate.kind !== 'go') {
                            if (passes >= SAVE_GATE_PASSES) {
                                const id = gate.ids[0]
                                refuse(this._partGateText({ kind: 'refuse', id, label: this._partLabel(id), reason: 'failed' }))
                                return
                            }
                            const control = decorable(origin)
                            markPending(control)
                            // the save is for this view and record: if either changes while it
                            // waits (A18), or the parts go away, it ends without being sent
                            const bindings = holders.map((h) => h._binding)
                            const records = holders.map((h) => h._record)
                            const view = viewKeyOf(this.component as ServerSideComponent | undefined)
                            if (autoSave) this._autoSaveGated.push(gatedKey)
                            void Promise.all(gated.map((p) => p.gateSave())).then((all) => {
                                clearPending(control)
                                if (autoSave) this._autoSaveGated = this._autoSaveGated.filter((k) => k !== gatedKey)
                                if (holders.some((h, i) => bindings[i] !== h._binding || !h.isConnected) || all.some((one) => one.kind === 'cancelled')) {
                                    // a save of the form: redrawn with the same record and view, it is asked again (it
                                    // sends what the form holds then); for another record or view a pressed Save says it
                                    // was not sent (the page left: nothing to say)
                                    const sameRecord = this.isConnected && holders.every((h, i) => records[i] === h._record && h.isConnected)
                                        && viewKeyOf(this.component as ServerSideComponent | undefined) === view
                                    if (sameRecord) {
                                        const parameters = initiatorComponent !== this && detail.parameters?.initiatorState
                                            ? { ...detail.parameters, initiatorState: heldBy(initiatorComponent, initiatorComponent.state) }
                                            : detail.parameters
                                        const { _partsGated: _p, ...rest } = detail as Record<string, unknown>
                                        void _p
                                        this.manageActionRequestedEvent(new CustomEvent('action-requested', {
                                            detail: { ...rest, parameters, _originElement: origin, _initiatorElement: initiatorComponent },
                                        }))
                                        return
                                    }
                                    if (!autoSave && this.isConnected) this.notify(chromeText('pressNotSent'))
                                    flow?.settle('cancelled')
                                    return
                                }
                                const g = all.find((one) => one.kind === 'refuse') ?? all[0]
                                if (g.kind === 'refuse') {
                                    refuse(this._partGateText(g), g)
                                    return
                                }
                                // what the form holds NOW: the user may have typed while it waited
                                const parameters = initiatorComponent !== this && detail.parameters?.initiatorState
                                    ? { ...detail.parameters, initiatorState: heldBy(initiatorComponent, initiatorComponent.state) }
                                    : detail.parameters
                                this.manageActionRequestedEvent(new CustomEvent('action-requested', {
                                    detail: { ...detail, parameters, _partsGated: passes + 1, _originElement: origin, _initiatorElement: initiatorComponent },
                                }))
                            })
                            return
                        }
                    }
                    // the parts are there: a refused AutoSave of this form waiting for them is no longer
                    // needed (this save sends what the form holds), and the next refusal is said again
                    this._autoSaveSettled(initiatorComponent, autoSave ? detail.actionId : undefined)
                    // validated once the parts are there: a required field in a part not loaded
                    // yet (on: shown, never shown) is loaded for the save, not reported empty
                    if (action.validationRequired) {
                        initiatorComponent.forgetRefusals()
                        initiatorComponent.checkValidations(action.fieldsToValidate)
                        if (!initiatorComponent.data._valid) {
                            initiatorComponent.notifyValidationErrors()
                            flow?.settle('error')
                            return
                        }
                        // what the last refusal said has been corrected
                        dismissKeyedToast(VALIDATION_TOAST)
                    }
                }
                const saveOf = saveForm ? { _saveForm: saveForm } : {}
                // what is sent now is judged again (a trigger's own request judges nothing)
                if (detail._origin?.kind !== 'trigger') (_pendingInitiatorComponent ?? this).forgetRefusals()
                _pendingInitiatorComponent = null
                const finalDetail = {
                    ...detail,
                    ...saveOf,
                    initiatorComponentId: this.id
                }
                // an action-tree item that declared its own `confirm` already asked (actionBar.ts)
                if (action && action.confirmationRequired && !detail._confirmed) {
                    this.callAfterConfirmation(action, () => this.requestActionCallToServerOrBubble(finalDetail, serverSideComponent, action, origin),
                        detail.actionId, detail.parameters, flow ? () => flow.settle('cancelled') : undefined)
                } else {
                    this.requestActionCallToServerOrBubble(finalDetail, serverSideComponent, action, origin)
                }

            } else {
                const parameters = {...detail.parameters}
                if (!parameters['initiatorState']) {
                    parameters['initiatorState'] = heldBy(this, this.state)
                }
                // The initiator is remembered only WHILE the action bubbles (the dispatch is
                // synchronous, re-dispatches by an event interceptor included). It used to stay
                // until an owner ran the action — so a bubble the owner refused ("select some rows
                // first", a leave the user declined) or that nobody claimed left it behind, and the
                // next validated action of any other component checked this one instead of itself.
                const outermost = !_pendingInitiatorComponent
                if (outermost) {
                    _pendingInitiatorComponent = this
                }
                try {
                    this.dispatchEvent(new CustomEvent(e.type, {
                        detail: {
                            ...e.detail,
                            _originElement: origin,
                            parameters
                        },
                        bubbles: true,
                        composed: true
                    }))
                } finally {
                    if (outermost) _pendingInitiatorComponent = null
                }
            }

        }
    }

    buildFieldLabelMap = (): Record<string, string> => {
        // Walks the WHOLE tree, metadata included: a crud's form fields (and a card's, a section's)
        // travel inside METADATA records rather than as children, and a field missing from this
        // map was reported to the user by its raw id ("title: Cannot be empty").
        const map: Record<string, string> = {}
        const seen = new Set<unknown>()
        const visit = (node: unknown) => {
            if (!node || typeof node !== 'object' || seen.has(node)) return
            seen.add(node)
            if (Array.isArray(node)) { node.forEach(visit); return }
            const o = node as Record<string, any>
            if (o.type === ComponentMetadataType.FormField && typeof o.fieldId === 'string'
                && typeof o.label === 'string' && o.label && !map[o.fieldId]) {
                map[o.fieldId] = o.label
            }
            for (const v of Object.values(o)) if (v && typeof v === 'object') visit(v)
        }
        visit(this.component?.children)
        visit((this.component as any)?.metadata)
        return map
    }

    /**
     * A service refused a write naming fields (its problem+json — `fieldErrorsOf`): each lands on
     * the form field it names (`fieldErrorTarget`), the toast lists them like a client-side
     * validation and the focus goes to the first. A field the form does not have is still listed,
     * by its name. False when there is nothing to show (the caller toasts as before).
     *
     * Each message lasts until its field is edited, and all of them until the form is sent again.
     * `said` is what the server says besides: a title for the toast, a text for its first line.
     */
    showServiceFieldErrors = (fieldErrors: Record<string, string> | undefined, said: { title?: string, text?: string } = {}): boolean => {
        if (!fieldErrors || Object.keys(fieldErrors).length === 0) return false
        const ids = Object.keys(this.buildFieldLabelMap())
        const errors: Record<string, string[]> = { ...((this.data?.errors ?? {}) as Record<string, string[]>) }
        for (const [name, message] of Object.entries(fieldErrors)) {
            const field = fieldErrorTarget(name, ids) ?? name
            errors[field] = [message]
            this._refusedFields = { ...this._refusedFields, [field]: message }
        }
        this.data = { ...(this.data ?? {}), errors }
        this.notifyValidationErrors(said)
        return true
    }

    /** this form raised a validation toast: it goes when the form does (its drawer closed, its step left) */
    private _validationToast: number | undefined

    notifyValidationErrors = (said: { title?: string, text?: string } = {}) => {
        const errors = (this.data?.errors ?? {}) as Record<string, string[]>
        const labelMap = this.buildFieldLabelMap()
        const lines: Array<{label: string | undefined, msg: string}> = []
        Object.entries(errors).forEach(([fieldId, fieldErrors]) => {
            if (!Array.isArray(fieldErrors)) return
            // no label anywhere: at least not the camelCase id ("startDate" → "Start date")
            const label = fieldId === '_component' ? undefined : (labelMap[fieldId] ?? humanizeFieldId(fieldId))
            fieldErrors.forEach(msg => {
                if (msg && !lines.some(l => l.label === label && l.msg === msg)) {
                    lines.push({label, msg})
                }
            })
        })
        if (lines.length === 0) {
            showToast({ text: chromeText('validationErrors'), variant: 'error', position: 'bottomEnd', duration: 3000, key: VALIDATION_TOAST }, this)
            this._validationToast = toastMark()
            return
        }
        const text = (said.title || chromeText('validationErrors')) + '\n' + (said.text ? said.text + '\n' : '')
            + lines.map(({ label, msg }) => label ? `• ${label}: ${msg}` : `• ${msg}`).join('\n')
        showToast({ text, variant: 'error', position: 'bottomEnd', duration: Math.max(3000, 1500 + lines.length * 1000), key: VALIDATION_TOAST }, this)
        this._validationToast = toastMark()
        this.focusFirstInvalidField()
    }

    notify = (message: string) => {
        showToast({ text: message, variant: 'error', position: 'bottomEnd', duration: 3000 }, this)
    }

    // Runs a @RestAction: fetches the external endpoint CLIENT-SIDE (url/headers/body interpolated
    // from the live state), then merges the object at resultPath into the form state (so bound
    // fields refresh) and shows a success toast; an error shows a failure toast. No Mateu round-trip.
    handleRestAction = (rest: RestActionDto, actionId?: string,
                        call: { parameters?: Record<string, unknown>, settled?: (ok: boolean, why?: UnconfirmedStepUp) => void } = {}) => {
        // The call's own parameters (a kanban move's `_cardId`/`_toColumnId` and the moved card's
        // row) sit over the state its templates read — on the proxied leg the server does the same
        // (RestProxyCalls.callState). `settled` tells the caller how it went (a move puts its card
        // back when the call fails).
        const callState = { ...this.state, ...(call.parameters ?? {}) }
        // Merge the fetched object (at resultPath) into the form state and toast — shared by the
        // direct and proxy paths, so a @RestAction/@RestData behaves the same either way.
        // Toast + navigate on success. Shared by the single-call path (after the response merges)
        // and the bulk path (once, after every row). A successRoute still holding ${ (an id the
        // response never supplied) is left alone; pointed back at the listing it reloads it.
        const announce = () => {
            dismissKeyedToast(VALIDATION_TOAST)
            if (restActionSettlesTheForm(rest, (this.component as ServerSideComponent | undefined)?.actions?.find((a) => a.id === actionId))) {
                this.formerState = { ...this.state }
                this.dispatchEvent(new CustomEvent('clean', { detail: { reason: 'load' }, bubbles: true, composed: true }))
            }
            // after the answer merged into the state, the call's parameters still over it
            const msg = interpolate(rest.successMessage, { ...this.state, ...(call.parameters ?? {}) }, this.data)
            if (msg) showToast({ text: msg, variant: 'success', position: 'bottomEnd', duration: 3000 }, this)
            const route = interpolate(rest.successRoute, this.state, this.data)
            if (!route || route.includes('${')) return
            // Landing on the route you are ALREADY on is the common case for a delete — the listing
            // sends you back to itself. Navigation sees no change and does nothing, so the row you
            // just deleted stays on screen, which reads as "it did not work". Re-run the listing's
            // search instead: same intent, and it is the only one of the two that refreshes.
            if (this.sameRoute(route)) {
                this.refreshListing()
                return
            }
            navigateToRoute(this, route)
        }
        const applyResult = (json: unknown) => {
            if (rest.resultPath != null) {
                const merged = getByPath(json, rest.resultPath)
                if (merged && typeof merged === 'object') {
                    this.state = { ...this.state, ...(merged as Record<string, unknown>) }
                }
            }
            announce()
            call.settled?.(true)
        }
        // Its source asked for a step-up nobody confirmed: the call was not made. After a "no" there is
        // nothing to say; when every attempt was refused it failed, and says so.
        const notConfirmed = (why: UnconfirmedStepUp) => {
            call.settled?.(false, why)
            if (why === 'failed') showToast({ text: chromeTextf('requestFailed', { status: '' }), variant: 'error', position: 'bottomEnd', duration: 3000 }, this)
        }
        const onError = (e: unknown) => {
            if (e instanceof UnconfirmedStepUpError) { notConfirmed(e.why); return }
            call.settled?.(false)
            console.warn('mateu: rest action failed', e)
            // a validation answer naming fields marks them on the form (and says so) instead
            if (e instanceof ExternalRestError && this.showServiceFieldErrors(e.fieldErrors)) return
            // a source nobody declared is a configuration mistake the user can name to someone,
            // not a transient failure: say which source, and keep the toast until it is read
            // what the service said (its error body) when it said something, else the generic text
            const text = e instanceof UnknownRestSourceError
                ? chromeTextf('unknownRestSource', { name: e.sourceName })
                : e instanceof ExternalRestError
                    ? (e.detail ?? chromeTextf('requestFailed', { status: ` (HTTP ${e.status})` }))
                    : chromeTextf('requestFailed', { status: '' })
            showToast({ text, variant: 'error', position: 'bottomEnd', duration: e instanceof UnknownRestSourceError ? 0 : 3000 }, this)
        }
        // A proxied call reports failure on appData._restfetchError ({status, message}) instead of on
        // _restfetch — the server no longer swallows an upstream 4xx/5xx into an empty body that reads
        // as success. So a failed write surfaces an error toast and never merges or navigates; onOk
        // runs only when the call actually succeeded.
        const handleProxyResult = (uiIncrement: any, onOk: (json: unknown) => void) => {
            const unconfirmed = unconfirmedStepUpOf(uiIncrement)
            if (unconfirmed) { notConfirmed(unconfirmed); return }
            const err = uiIncrement?.appData?.['_restfetchError']
            if (err) {
                call.settled?.(false)
                if (this.showServiceFieldErrors(fieldErrorsFrom(err?.fieldErrors))) return
                const status = typeof err?.status === 'number' && err.status > 0 ? ` (HTTP ${err.status})` : ''
                // the server passes on what the service said (_restfetchError.detail), as text
                const detail = typeof err?.detail === 'string' && err.detail.trim() ? err.detail : undefined
                showToast({ text: detail ?? chromeTextf('requestFailed', { status }), variant: 'error', position: 'bottomEnd', duration: 3000 }, this)
                return
            }
            onOk(uiIncrement?.appData?.['_restfetch'])
        }
        // Whether a call is proxied is read off the RESOLVED source, not the declared one: a surface
        // that names a catalogue entry by `ref` carries nothing but the name, and proxying is a fact
        // about the endpoint, declared once in the catalogue. Reading the flag before resolving sent
        // every by-ref call down the direct path — where `${secret.X}` does not exist, so the header
        // travelled as its own placeholder and the endpoint answered 401.
        // …and a source answered from its SAMPLE (sample mode) is never proxied: there may be no server.
        const isProxy = viaProxy(rest.source)
        const kind = actionId === '__restdata__' ? 'data' : 'action'

        // The proxied leg rides `__restfetch__`, which reads as a component's own (local, background)
        // request; a WRITE is the user's press, so it shows the page's busy state like any action
        // (W-1). Its exclusivity is the REST action's own slot (taken in manageActionRequestedEvent),
        // not `__restfetch__`'s, which several sources share.
        const proxiedBackground = kind === 'action' ? false : undefined

        // With a platform interceptor (offline sync, restInterceptor.ts) a proxied call of a catalogue
        // source is made as a promise it can stand in for: one `__restfetch__`, its parameters over
        // the state (the server lays them over it too — RestProxyCalls.callState).
        const intercepted = isProxy && !!rest.source?.ref && hasRestSourceInterceptor()
        const proxiedOnce = (extra: Record<string, unknown>): Promise<unknown> => new Promise((resolve, reject) => {
            this.manageActionRequestedEvent(new CustomEvent('action-requested', {
                detail: {
                    actionId: '__restfetch__',
                    parameters: { ...(call.parameters ?? {}), ...extra, _sourceKind: kind, _sourceId: actionId },
                    callback: (uiIncrement: any) => {
                        const unconfirmed = unconfirmedStepUpOf(uiIncrement)
                        if (unconfirmed) { reject(new UnconfirmedStepUpError(unconfirmed)); return }
                        const err = uiIncrement?.appData?.['_restfetchError']
                        if (err) {
                            const detail = typeof err?.detail === 'string' && err.detail.trim() ? err.detail : undefined
                            reject(new ExternalRestError(typeof err?.status === 'number' ? err.status : 0, detail,
                                fieldErrorsFrom(err?.fieldErrors)))
                        } else resolve(uiIncrement?.appData?.['_restfetch'])
                    },
                    callbackonly: true,
                    background: proxiedBackground,
                },
                bubbles: true,
                composed: true
            }))
        })

        // Bulk: run the call once per checked row (crud_selected_items). For a PROXY source the loop
        // runs server-side (one __restfetch__ with _forEachSelectedRow — one round trip, the secret
        // stays on the server). For a DIRECT source the browser loops, the calls concurrently.
        // Either way, announce once — and say how it went (`settled`: the action's slot is given back).
        if (rest.forEachSelectedRow) {
            const rows = (this.state['crud_selected_items'] as Record<string, unknown>[] | undefined) ?? []
            if (!rows.length) { this.notify(chromeText('selectRowsFirst')); call.settled?.(false); return }
            if (intercepted) {
                // one row after the other (identical writes in flight would be refused as doubles)
                rows.reduce<Promise<unknown>>((done, row) => done.then(() =>
                    interceptRestSource(proxiedCallOf(rest.source, undefined, { ...callState, ...row }), () => proxiedOnce(row))),
                Promise.resolve())
                    .then(() => { announce(); call.settled?.(true) })
                    .catch(onError)
                return
            }
            if (isProxy) {
                this.manageActionRequestedEvent(new CustomEvent('action-requested', {
                    detail: {
                        actionId: '__restfetch__',
                        parameters: { _sourceKind: kind, _sourceId: actionId, _forEachSelectedRow: true },
                        callback: (uiIncrement: any) => handleProxyResult(uiIncrement, () => { announce(); call.settled?.(true) }),
                        callbackonly: true,
                        background: proxiedBackground,
                    },
                    bubbles: true,
                    composed: true
                }))
                return
            }
            Promise.all(rows.map(row =>
                fetchExternalJson(rest.source, templateResolver({ ...this.state, ...row }, this.data))))
                .then(() => { announce(); call.settled?.(true) })
                .catch(onError)
            return
        }

        // Single call. Proxy mode routes through the Mateu server (no CORS, secrets injected
        // server-side) via the reserved __restfetch__ action; the __restdata__ (screen-load) id
        // resolves the class @RestData source, any other id is a @RestAction method.
        if (intercepted) {
            interceptRestSource(proxiedCallOf(rest.source, undefined, callState), () => proxiedOnce({}))
                .then(applyResult)
                .catch(onError)
            return
        }
        if (isProxy) {
            this.manageActionRequestedEvent(new CustomEvent('action-requested', {
                detail: {
                    actionId: '__restfetch__',
                    parameters: { ...(call.parameters ?? {}), _sourceKind: kind, _sourceId: actionId },
                    callback: (uiIncrement: any) => handleProxyResult(uiIncrement, applyResult),
                    callbackonly: true,
                    background: proxiedBackground,
                },
                bubbles: true,
                composed: true
            }))
            return
        }
        const resolve = templateResolver(callState, this.data)
        // The same resolver over a json-escaped copy of the state, for the body of a JSON request.
        const resolveJson = (t: string | undefined) => interpolate(t, jsonSafe(callState), jsonSafe(this.data))
        fetchExternalJson(rest.source, resolve, undefined, resolveJson)
            .then(applyResult)
            .catch(onError)
    }

    /** Whether a route names the screen already on display. */
    private sameRoute(route: string) {
        const strip = (r: string) => r.replace(/^\/+/, '').replace(/\/+$/, '').split('?')[0]
        return strip(route) === strip(window.location.pathname)
    }

    /**
     * Re-runs the search of the listing inside this component, if there is one. Reached through the
     * DOM rather than an event because the crud is a DESCENDANT: an event dispatched here bubbles
     * away from it, and the listener that would catch it sits on the filter bar below.
     */
    private refreshListing() {
        let crud: any = null
        const walk = (root: ParentNode) => {
            const found = (root as Element).querySelector?.('mateu-table-crud')
            if (found) crud = found
            ;(root as Element).querySelectorAll?.('*').forEach(el => {
                if ((el as any).shadowRoot) walk((el as any).shadowRoot)
            })
        }
        walk(this.renderRoot as unknown as ParentNode)
        crud?.search?.()
    }

    callAfterConfirmation = (action: Action, callback: Function, actionId: string = action.id, parameters?: Record<string, unknown>,
                             onCancel?: () => void) => {
        // The modal lives in <body>: it goes away with this component (a navigation while it is
        // open), and so do its listeners.
        // The id asked for, not the declared one: a wildcard (`action-on-row-*`) names no action.
        const asked = confirmationAskedOf(action, actionId, this.component, this.state, parameters)
        // what it says of the page: `${state.cancelText}`, the fee of the booking on screen
        const said = withResolvedTexts(action, (text) => interpolate(text, this.state, this.data,
            { appState: this.appState ?? {}, appData: this.appData ?? {} }))
        openConfirmDialog(confirmationDialogTexts({ ...said, id: actionId }, asked), () => callback(), this.connection.signal, onCancel)
    }

    /**
     * One command of a declared flow (the page's own, or the action catalogue's). A `Navigate` to a
     * route of the app moves the app there in place — the `route-changed` + `navigate-to-requested`
     * pair every shell honours (and the editor's Play), exactly what a shell flow's Navigate does —
     * instead of reloading the whole page; a URL still leaves it. The rest: the common applier.
     */
    applyFlowCommand = (command: UICommand) => {
        if (command.type === 'NavigateTo') {
            const route = inAppRoute(command.data)
            if (route !== undefined) {
                leaveToRoute(this, route)
                return
            }
        }
        this.applyCommand(command)
    }

    /** How to cancel the actions flows of this component are waiting for (see disconnectedCallback). */
    private _flowWaits = new Set<() => void>()

    /**
     * Runs a declared flow that waits (a `Flow` command, flowSteps.ts) on this component: its
     * pressed control stays busy for the whole flow, and a second click while it runs is ignored.
     */
    runWaitingFlow = async (action: Action, flow: import('@infra/ui/flowSteps.ts').FlowData,
                            parameters: Record<string, unknown> | undefined, origin?: Element,
                            busyLabel?: string): Promise<FlowOutcome> => {
        const key = pendingKey(this.id, 'flow:' + action.id)
        if (!pendingActions.begin(key)) return 'cancelled'
        const control = decorable(origin)
        const busy = () => markPending(control, { busyLabel: busyLabel ?? action.busyLabel })
        busy()
        const view = viewKeyOf(this.component as ServerSideComponent | undefined)
        let running = true
        const host = webFlowHost({
            owner: 'component:' + this.id,
            scope: () => ({
                state: (this.state ?? {}) as Record<string, unknown>,
                data: (this.data ?? {}) as Record<string, unknown>,
                appState: (this.appState ?? {}) as Record<string, unknown>,
                appData: (this.appData ?? {}) as Record<string, unknown>,
                route: ((this.data as Record<string, unknown> | undefined)?.['_routeParams'] ?? {}) as Record<string, unknown>,
            }),
            apply: (command) => this.applyFlowCommand(command),
            request: (actionId, actionParameters, token: FlowToken) => this.manageActionRequestedEvent(new CustomEvent('action-requested', {
                detail: { actionId, parameters: actionParameters, _originElement: origin, _flow: token },
                bubbles: true, composed: true,
            })),
            declared: (actionId) => (this.component as ServerSideComponent | undefined)?.actions?.find(a => a.id === actionId)
                ?? (this.ancestorClaims(actionId) ? undefined : getCatalogueAction(actionId)),
            alive: () => this.isConnected && viewKeyOf(this.component as ServerSideComponent | undefined) === view,
            inOverlay: () => !!enclosingOverlay(this),
            notify: (text) => this.notify(text),
            stoppedText: chromeText('flowStopped'),
            stillRunning: () => { if (running) busy() },
        }, parameters, this._flowWaits)
        try {
            return await runFlow(flow, host, { id: action.id })
        } finally {
            running = false
            pendingActions.end(key)
            clearPending(control)
        }
    }

    requestActionCallToServerOrBubble = (detail: {
        actionId: string,
        parameters: Record<string, unknown>,
        callback: (() => void) | undefined,
        callbackonly: boolean,
        initiatorComponentId: string,
        callbackToken: string,
        _busyLabel?: string
    }, serverSideComponent: ServerSideComponent, action: Action | undefined, origin?: Element) => {
        if (action && action.bubble) {
            const parameters = {...detail.parameters}
            if (!parameters['initiatorState']) {
                parameters['initiatorState'] = heldBy(this, this.state)
            }
            this.dispatchEvent(new CustomEvent('action-requested', {
                detail: {
                    ...detail,
                    _originElement: origin,
                    // what the pressed button says while it runs is declared HERE; the owner that
                    // runs it knows the action by its own declaration (`action-on-row-*`), without it
                    _busyLabel: detail._busyLabel ?? action.busyLabel,
                    parameters
                },
                bubbles: true,
                composed: true
            }))
        } else {
            this.requestActionCallToServer(detail, serverSideComponent, action, origin)
        }
    }

    requestActionCallToServer = (detail: {
        actionId: string,
        parameters: Record<string, unknown>,
        callback: (() => void) | undefined,
        callbackonly: boolean,
        initiatorComponentId: string,
        callbackToken: string,
        background?: boolean,
        fromOnLoad?: boolean,
        /** the busy label of the component the action bubbled from */
        _busyLabel?: string
    }, serverSideComponent: ServerSideComponent, action: Action | undefined, origin?: Element) => {

        const flow = flowTokenOf(detail)
        if (action && action.href) {
            safeNavigate(action.href)
            flow?.settle('ok')
            return
        }

        if (action && action.js) {
            try {
                // statements: RunJS opt-in only (runJs.ts)
                runJs(action.js, {
                    state: this.state ?? {}, data: this.data ?? {},
                    appState: this.appState ?? {}, appData: this.appData ?? {},
                    component: this.component,
                }, this)
                this.state = { ...this.state}
                this.data = { ...this.data}
            } catch (e) {
                console.error('when evaluating ' + action.js, e, this.component, this.state, this.data)
            }
        }

        if (action && action.customEvent) {
            this.dispatchEvent(new CustomEvent(action.customEvent.name, {
                detail: action.customEvent.detail,
                bubbles: true,
                composed: true
            }))
        }

        if (action && (action.js || action.customEvent)) {
            flow?.settle('ok')
            return
        }

        // A declared flow that WAITS (3.5): one `Flow` command, run step by step (flowSteps.ts);
        // each of its RunAction steps comes back through this component's ordinary path
        const waiting = waitingFlowOf(action)
        if (action && waiting) {
            void this.runWaitingFlow(action, waiting, detail.parameters, origin, detail._busyLabel)
                .then((outcome) => flow?.settle(outcome))
            return
        }

        // A declared client-side flow (coherence-plan #3): the action carries wire commands lowered
        // from its fluent steps. Every v0 verb is one existing command, so we run them with the
        // command applier we already have — no server round-trip. Applied on THIS component (the
        // one that fired the action); a null targetComponentId means "the firing component".
        // Its placeholders (a Navigate route `missions/${state._markerId}`) read this component's
        // state and data, with the action's parameters on top of the state.
        if (runDeclaredFlow(action, this.applyFlowCommand, {
            state: this.state, data: this.data, parameters: detail.parameters,
            appState: this.appState, appData: this.appData,
        })) {
            flow?.settle('ok')
            return
        }

        // @RestAction: call an arbitrary REST endpoint CLIENT-SIDE instead of dispatching to the
        // Mateu server — fetch + toast + optional merge of the response into the form state.
        // A save of a form (a validated action, an AutoSave) behind a run of the same action in flight here waits its
        // turn instead of being dropped by the double-submit guard (the newer text waited for the next edit, and a
        // pressed Save was lost without a word): see `_saveTurn`
        if (this._saveTurn(detail as SaveDetail, origin)) return

        if (action && action.restAction) {
            // the route's data (`data:` on a route) read through `${route.x}`, asked before the
            // page's data — the route scope in it — is here (a screen drawn from the cached structure
            // on Back): it waits for the route scope rather than call a url with a hole in it
            if (action.id === '__restdata__' && !hasRouteScope(this.data) && readsRouteScope(action.restAction.source)) {
                const parameters = detail.parameters as Record<string, unknown> | undefined
                this._restDataWaitingForRoute = () => this.handleRestAction(action.restAction!, action.id, { parameters })
                return
            }
            const outerSettled = (detail as { settled?: (ok: boolean, why?: UnconfirmedStepUp) => void }).settled
            // A REST action is how a definition-only page or a static bundle WRITES: it gets the
            // double-submit guard and the pressed control's busy state of a server action (W-1) —
            // a double click on Save sent two POSTs, and nothing showed the press was heard.
            // A read (the route's __restdata__ load, an idempotent action) is not exclusive.
            const exclusive = action.id !== '__restdata__' && !isIdempotentAction(action.id, action.idempotent)
            let settled = (ok: boolean, why?: UnconfirmedStepUp) => {
                outerSettled?.(ok, why)
                flow?.settle(ok ? 'ok' : why === 'cancelled' ? 'cancelled' : 'error')
            }
            if (exclusive) {
                const key = pendingKey(this.id, action.id)
                if (!pendingActions.begin(key)) { this._changeWaits(detail); this._pressDropped(detail); flow?.settle('cancelled'); return }
                this._pressStarts(detail)
                const control = decorable(origin)
                const busyLabel = detail._busyLabel ?? action.busyLabel
                markPending(control, { busyLabel })
                announceBusy({ ...action, busyLabel }, control)
                this._pendingRestWrites.set(key, control)
                settled = (ok: boolean, why?: UnconfirmedStepUp) => {
                    this._releaseRestWrite(key)
                    this._pressEnded(action.id)
                    outerSettled?.(ok, why)
                    flow?.settle(ok ? 'ok' : why === 'cancelled' ? 'cancelled' : 'error')
                }
            }
            // (a save of a form: its run starts now, and ends with the REST call — no backend event comes for it)
            if (this._saveRunStarts(detail as SaveDetail, action)) {
                const before = settled
                settled = (ok: boolean, why?: UnconfirmedStepUp) => { before(ok, why); this._saveRunEnded(action.id, ok ? 'ok' : 'failed') }
            }
            this.handleRestAction(action.restAction, action.id,
                { parameters: detail.parameters as Record<string, unknown> | undefined, settled })
            return
        }

        if ('search' == detail.actionId) {
            const searchState = (detail.parameters as any)?._searchState
            if (searchState) {
                this.state = { ...this.state, ...searchState }
                // The listing asked for this search itself (it read its filters off the URL): it
                // IS the search this component's OnLoad trigger was going to fire, with the same
                // state — so the trigger counts as fired instead of repeating it (onLoadTimes.ts).
                standInForOnLoad((this.component as ServerSideComponent)?.triggers, 'search')
            } else if (hasSelection(this.state.crud_selected_items)) {
                // A search this component runs by itself (the listing-changed event of a delete or
                // its Undo) brings other rows: the selection it absorbed for the delete is not
                // theirs. Kept, it travelled back down to the listing and the restored row came back
                // selected after the Undo (the listing's own searches already start with none).
                this.state = { ...this.state, crud_selected_items: [] }
            }
            if (!searchState && !this.state.size) {
                // the page the route asked for (?page=N travels in the state) is kept: resetting it
                // here made a deep link to page 2 answer page 1
                // the size its listing declares: a list embedded in a record asked for ten whatever it said
                this.state = { ...this.state, size: declaredPageSizeOf(this.component) ?? 10, page: this.state.page ?? 0, sort: [] }
            }
        }

        // Double-submit guard + local busy state. A `background` action (autosave, polling) is
        // invisible by design and must never dim a control nor block its own next run, so it
        // opts out entirely. A trigger (OnLoad/OnSuccess poll) can force background even when the
        // action itself is not declared background — a status re-fetch should refresh in silence.
        // A component's own request (a combo's option search…) shows its own loading: it is
        // background for the page — no veil, no pressed-control pulse (localRequests).
        const background = detail.background ?? action?.background ?? (isLocalRequest(detail.actionId) || undefined)
        // A write the USER asked for (not one an OnLoad trigger fired): when its answer re-renders this
        // view in place, the view loads again like on opening — a listing an action returns shows
        // its new rows (onLoadTimes.ts). An OnLoad action answering `this` keeps its count.
        if (!detail.fromOnLoad && !isIdempotentAction(detail.actionId, action?.idempotent)) {
            this._userWroteSinceRender = true
        }
        if (!background && detail.actionId !== '__restfetch__') {
            // (the proxied leg of a REST write is guarded, and its control shown busy, by the REST
            // action that sends it — W-1)
            // Reads are exempt from the EXCLUSIVITY half of the guard. The guard exists because a
            // second POST of a write means a second row; a second read means fresher data. Worse,
            // blocking them would break type-ahead: while the search for "ma" is in flight the
            // search for "mad" would be dropped and the user would be left looking at stale
            // results. Latest-wins is the correct semantics for a read, first-wins for a write.
            const exclusive = !isIdempotentAction(detail.actionId, action?.idempotent)
            if (exclusive && !pendingActions.begin(pendingKey(this.id, detail.actionId))) {
                // refused by its own double-submit guard: a flow waiting for it ends cancelled
                this._changeWaits(detail)
                this._pressDropped(detail)
                flow?.settle('cancelled')
                return
            }
            if (exclusive) this._pressStarts(detail)
            // The busy affordance applies either way — a slow read should still show that the
            // press was heard.
            const control = decorable(origin)
            this._pendingOrigins.set(detail.actionId, control)
            this._pendingToastMarks.set(detail.actionId, toastMark())
            const busyLabel = detail._busyLabel ?? action?.busyLabel
            markPending(control, { busyLabel })
            announceBusy({ ...action, busyLabel }, control)
        }

        // A bubbled action (e.g. a @ViewToolbarButton on a crud's detail view, whose action is
        // declared on the crud host rather than on the form) carries its originator's state in
        // parameters.initiatorState — the form the button lives on, WITH its id. That is what the
        // server's getComponentState(EntityType.class) must see, not this ancestor's own state (the
        // crud list: filters/paging, no id). resolveComponentState prefers it when present; a direct
        // action has no initiatorState and keeps its own state.
        // One Save across levels: a validated action (the host's Save) carries the state of every
        // loaded island inside this component that takes part in its save (hostSaveIslands.ts).
        // A listing's search is a READ whose latest request is the only one wanted: type "ma",
        // then "madrid", and the broader — slower — search answers last. Applied in arrival order
        // its rows replaced the ones the search box still describes. Each search of a listing (or
        // of this component, when it names none) supersedes the previous one still in flight, whose
        // answer the transport then drops like that of a view no longer on screen. An infinite
        // listing's page fetches (they carry a callback each) are all wanted.
        let superseded: (() => boolean) | undefined
        if (detail.actionId === 'search' && !detail.callback) {
            // The search of the OnLoad trigger names no listing, and is the same read as the one the
            // listing asks for by its name: text typed while the page was still loading lost its rows
            // to the slower, unfiltered first answer. With several listings here nobody can tell
            // whose rows it brings, so there it only counts against its own kind.
            const key = String((detail.parameters as { crudId?: unknown } | undefined)?.crudId ?? '')
            const turn = ++this._searchTurn
            this._searchTurns.set(key, turn)
            superseded = () => {
                const named = [...this._searchTurns.keys()].filter(k => k !== '')
                const same = named.length > 1 ? [key] : ['', ...named]
                return same.some(k => (this._searchTurns.get(k) ?? 0) > turn)
            }
        }

        const ownState = resolveComponentState(this.state, detail.parameters, detail.actionId)
        const componentState = action?.validationRequired
            ? withIslands(ownState, collectHostSaveIslands(this))
            : ownState

        this._noteNoIdentityRun(detail.actionId, action, background)
        this._saveRunStarts(detail as SaveDetail, action)
        this.dispatchEvent(new CustomEvent('server-side-action-requested', {
            detail: {
                route: this.route,
                consumedRoute: this.consumedRoute,
                componentState,
                parameters: detail.parameters ?? {},
                actionId: detail.actionId,
                serverSideType: serverSideComponent.serverSideType,
                serverSideComponentRoute: serverSideComponent.route,
                initiatorComponentId: detail.initiatorComponentId??serverSideComponent.id,
                initiator: this,
                background,
                fromOnLoad: detail.fromOnLoad,
                sse: action?.sse,
                timeoutMillis: action?.timeoutMillis,
                idempotent: action?.idempotent,
                callback: detail.callback,
                callbackonly: detail.callbackonly,
                callbackToken: detail.callbackToken??this.callbackToken,
                // a newer search of the same listing was sent since (see above)
                superseded,
                // where it came from: the detail's own _origin (triggers, events), an agent scope or
                // the user's last click/key, with the control and its field (actionOrigin.ts)
                origin: actionOriginOf(detail as never, origin),
                // a flow waiting for it is told how it ended, once its answer was applied
                flowSettle: this._settleOf(detail as never, flow?.settle)
            },
            bubbles: true,
            composed: true
        }))

    }

    handleBackendSucceeded = (e: Event) => {
        const customEvent = e as CustomEvent
        // a part with this action in `reloadAfter` loads again
        if (customEvent.detail?.actionId) {
            this._deferredParts?.actionSucceeded(customEvent.detail.actionId)
            // …and a listing's loaded column (they live in the listing, below this page)
            window.dispatchEvent(new CustomEvent(ACTION_SUCCEEDED_EVENT, { detail: { actionId: customEvent.detail.actionId } }))
        }
        if (customEvent.detail.actionId) {
            const serverSideComponent = this.component as ServerSideComponent
            serverSideComponent.triggers?.filter(trigger => trigger.type == TriggerType.OnSuccess)
                .filter(trigger => (e as CustomEvent).detail.actionId == trigger.calledActionId)
                .forEach(trigger => {
                    if (!trigger.condition || this._evalExpr(trigger.condition)) {
                        e.preventDefault()
                        e.stopPropagation()
                        if (trigger.timeoutMillis > 0) {
                            const callbackToken = this.callbackToken
                            // (a tick of the view that scheduled it only — see the AutoSave timer)
                            const view = viewKeyOf(serverSideComponent)
                            const later = (run: () => void) => trigger.actionId === trigger.calledActionId
                                ? this.pollLater(trigger.actionId, run, trigger.timeoutMillis)
                                : setTimeout(run, trigger.timeoutMillis)
                            later(() => {
                                if (!this.isConnected
                                    || viewKeyOf(this.component as ServerSideComponent | undefined) !== view) return
                                this.manageActionRequestedEvent(new CustomEvent('action-requested', {
                                    detail: {
                                        actionId: trigger.actionId,
                                        background: trigger.background,
                                        callbackToken
                                    },
                                    bubbles: true,
                                    composed: true
                                }))
                            })
                        } else {
                            this.manageActionRequestedEvent(new CustomEvent('action-requested', {
                                detail: {
                                    actionId: trigger.actionId,
                                    background: trigger.background
                                },
                                bubbles: true,
                                composed: true
                            }))
                        }
                    }
                })
        }
    }

    handleBackendFailed = (e: Event) => {
        const customEvent = e as CustomEvent
        if (customEvent.detail.actionId) {
            const serverSideComponent = this.component as ServerSideComponent
            serverSideComponent.triggers?.filter(trigger => trigger.type == TriggerType.OnError)
                .filter(trigger => (e as CustomEvent).detail.actionId == trigger.calledActionId)
                .forEach(trigger => {
                    if (!trigger.condition || this._evalExpr(trigger.condition)) {
                        e.preventDefault()
                        e.stopPropagation()
                        this.manageActionRequestedEvent(new CustomEvent('action-requested', {
                            detail: {
                                actionId: trigger.actionId
                            },
                            bubbles: true,
                            composed: true
                        }))
                    }
                })
        }
    }

    /**
     * Moves the focus to the first field the server rejected.
     *
     * Refusing to submit without saying where the problem is leaves a keyboard or screen-reader
     * user to walk the whole form looking for it — and on a long form the offending field is
     * often scrolled out of sight even for everyone else. WCAG asks that the error be identified;
     * putting the focus on it identifies it in the most direct way available.
     *
     * The control is found by the `invalid` flag mateu-field sets from the same errors, so this
     * stays correct without a second mapping from field id to DOM. It runs on the next frame
     * because the flags are applied in the render that this call precedes.
     */
    private focusFirstInvalidField() {
        // The flags are set by each mateu-field's own `updated()`, which runs after the render
        // this call precedes — so look on the frame AFTER next, and give it one more try if the
        // fields have not caught up yet.
        const attempt = (remaining: number) => requestAnimationFrame(() => {
            const control = this.findFirstInvalid(this.renderRoot as ParentNode)
            if (control) {
                // a field in a hidden tab (at any depth) or a collapsed panel cannot take the
                // focus: open everything on the way first, then focus once it shows
                const focus = () => {
                    // a phone's date picker opens its calendar on focus(), over the message: show it
                    if (!opensOnFocus(control)) control.focus?.()
                    control.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
                }
                if (revealHiddenAncestors(control) > 0) {
                    requestAnimationFrame(() => requestAnimationFrame(focus))
                } else {
                    focus()
                }
                return
            }
            if (remaining > 0) attempt(remaining - 1)
        })
        attempt(3)
    }

    /**
     * First control flagged invalid, crossing shadow boundaries.
     *
     * Every field renders through nested custom elements, so a plain `querySelectorAll` from the
     * component's own root sees none of the actual inputs — it stops at the first shadow
     * boundary and finds nothing to focus.
     */
    private findFirstInvalid(root: ParentNode): HTMLElement | null {
        if (!root?.querySelectorAll) return null
        for (const el of Array.from(root.querySelectorAll<HTMLElement>('*'))) {
            if ((el as HTMLElement & { invalid?: boolean }).invalid === true) return el
            if (el.shadowRoot) {
                const nested = this.findFirstInvalid(el.shadowRoot)
                if (nested) return nested
            }
        }
        return null
    }

    /** The latest search sent per listing id ('' = this component's own): see requestActionCallToServer. */
    private _searchTurns = new Map<string, number>()
    private _searchTurn = 0

    /** Controls decorated as busy by this component, by action id, so each can be un-decorated. */
    private _pendingOrigins = new Map<string, Element | undefined>()

    /** When each of those runs started: its success retires a validation toast older than that. */
    private _pendingToastMarks = new Map<string, number>()

    /** The OnValueChange actions asked for while the same action ran, with the field and the view they were asked from. */
    private _changesWaiting = new Map<string, { origin: unknown, view: string | undefined }>()

    /** A field changed while its action was running: the answer on its way is of the values before. It runs once more after it. */
    private _changeWaits(detail: { actionId: string, _origin?: { kind?: string, fieldId?: string } }) {
        if (detail._origin?.kind !== 'trigger' || !detail._origin.fieldId) return
        this._changesWaiting.set(detail.actionId, { origin: detail._origin, view: viewKeyOf(this.component as ServerSideComponent | undefined) })
    }

    private _changeGoes(actionId: string) {
        const waiting = this._changesWaiting.get(actionId)
        if (!waiting) return
        this._changesWaiting.delete(actionId)
        // after the answer that ended has been applied
        setTimeout(() => {
            if (!this.isConnected || viewKeyOf(this.component as ServerSideComponent | undefined) !== waiting.view) return
            this.manageActionRequestedEvent(new CustomEvent('action-requested', { detail: { actionId, _origin: waiting.origin }, bubbles: true, composed: true }))
        })
    }

    /**
     * Releases the in-flight slot (and the control's busy state) for `actionId`, or for every
     * action of this component when no id is given — a cancellation carries none, and abandoning
     * a component abandons all of its runs.
     */
    private _releasePending(actionId?: string) {
        const ids = actionId !== undefined ? [actionId] : Array.from(this._pendingOrigins.keys())
        ids.forEach(id => {
            pendingActions.end(pendingKey(this.id, id))
            this._changeGoes(id)
            clearPending(this._pendingOrigins.get(id))
            this._pendingOrigins.delete(id)
            this._pendingToastMarks.delete(id)
        })
    }

    /**
     * The transport reports every outcome on the initiator — this component — as a composed,
     * bubbling event, so a child component's outcome passes through here on its way up. Only the
     * run this component started may be released, hence the at-target check: `composedPath()[0]`
     * is the real dispatcher even across shadow boundaries, where `target` has been retargeted.
     */
    /**
     * A run whose pressed control shows the wait (the busy button) says so on its
     * `backend-called-event`, at target, before the event bubbles to the caller: the caller then
     * raises no veil for it at all, so the rest of the screen stays usable (waitIndicator.ts).
     */
    private _backendCalledListener = (e: Event) => {
        const path = typeof e.composedPath === 'function' ? e.composedPath() : []
        if ((path[0] ?? e.target) !== this) return
        const control = this._pendingOrigins.get((e as CustomEvent).detail?.actionId)
        if (control?.isConnected && control.hasAttribute('data-mateu-pending')) announceLocalFeedback(e)
    }

    private _backendSettledListener = (e: Event) => {
        const path = typeof e.composedPath === 'function' ? e.composedPath() : []
        if ((path[0] ?? e.target) !== this) return
        const actionId = (e as CustomEvent).detail?.actionId
        const started = this._pendingToastMarks.get(actionId)
        if (e.type === 'backend-succeeded-event' && started !== undefined) dismissKeyedToast(VALIDATION_TOAST, started)
        this._releasePending(actionId)
        this._noIdentityRunEnded(actionId, e.type)
        if (typeof actionId === 'string') {
            this._pressEnded(actionId)
            this._saveRunEnded(actionId, e.type === 'backend-succeeded-event' ? 'ok' : 'failed')
        }
        // the proxied leg of a REST write (`__restfetch__`) that failed in transport never reaches
        // its callback: what it held is given back here (an answer reaches it — no harm twice)
        if (actionId === '__restfetch__' && e.type !== 'backend-succeeded-event') this._releaseRestWrite()
    }

    /** Actions in flight sent from a record without identity on a page with load parts, with when they give up. */
    private _noIdRuns = new Map<string, number>()
    /** Presses waiting for them, in the order pressed (one each), with the record and view they were pressed on. */
    private _noIdQueue: { actionId: string, record: number, view: string, run: () => boolean, cancel: () => void }[] = []
    private _noIdTimer: ReturnType<typeof setTimeout> | undefined

    /**
     * A run a press waits for: one that changes something (it may be a first save assigning the id), bounded by the
     * transport's default ceiling. A streaming run (`sse`) or one declared longer is not waited for: the other buttons
     * of a new record's form would be held for minutes.
     */
    private _tracksNoIdentity(actionId: string, action: { idempotent?: boolean, sse?: boolean, timeoutMillis?: number } | undefined): boolean {
        return !!this._deferredParts && actionId !== '__restfetch__' && actionId !== '__restdata__'
            && !isIdempotentAction(actionId, action?.idempotent) && !action?.sse
            && !((action?.timeoutMillis ?? 0) > NO_ID_WAIT_CEILING_MS)
            // (0 too: a primitive `long id` not saved yet; a record whose id really is 0 only waits a little)
            && isDefaultValue((this.state as Record<string, unknown> | undefined)?.id)
    }

    private _waitsForNoIdentity(actionId: string, action: { idempotent?: boolean, sse?: boolean, timeoutMillis?: number } | undefined,
                                detail: { _load?: string }): boolean {
        // leaving is never held (Cancel, Back): it asks about unsaved changes as always and goes at once
        if (detail._load || isLeaveAction(actionId, (this.component as ServerSideComponent | undefined)?.actions?.map((a) => a.id) ?? [])) return false
        if (!this._tracksNoIdentity(actionId, action)) return false
        const now = Date.now()
        for (const [id, until] of this._noIdRuns) if (now > until) this._noIdRuns.delete(id)
        // the same action pressed again while it runs: the double-submit guard drops it (one CREATE, no UPDATE)
        if (this._noIdRuns.has(actionId)) return false
        return this._noIdRuns.size > 0
    }

    private _noteNoIdentityRun(actionId: string, action: { idempotent?: boolean, sse?: boolean, timeoutMillis?: number } | undefined,
                               background: boolean | undefined) {
        if (background || !this._tracksNoIdentity(actionId, action)) return
        // (a run with no outcome past its ceiling isn't waited for)
        this._noIdRuns.set(actionId, Date.now() + (action?.timeoutMillis ?? NO_ID_WAIT_CEILING_MS) + 5_000)
    }

    /** Queues a press until the runs in flight end; past their ceiling, it is dropped and its button freed. */
    private _waitForNoIdentity(actionId: string, run: () => boolean, cancel: () => void) {
        const view = viewKeyOf(this.component as ServerSideComponent | undefined) ?? ''
        this._noIdQueue.push({ actionId, record: this._record, view, run, cancel })
        const until = Math.max(...this._noIdRuns.values())
        if (this._noIdTimer) clearTimeout(this._noIdTimer)
        this._noIdTimer = setTimeout(() => this._dropWaiting(true), Math.max(0, until - Date.now()))
    }

    /** Drops what waits; `tell`: the person is told it wasn't sent (a failure shows its own error instead). */
    private _dropWaiting(tell = false) {
        if (this._noIdTimer) clearTimeout(this._noIdTimer)
        this._noIdTimer = undefined
        const dropped = this._noIdQueue.splice(0)
        dropped.forEach((q) => q.cancel())
        if (tell && dropped.length && this.isConnected) this.notify(chromeText('pressNotSent'))
    }

    /**
     * A run ended. Answered: what waited goes, from the state then (with the id a first save assigned) — unless the
     * screen it was pressed on is gone: another view, or another record (the number moved; a first save's state
     * answer doesn't move it). Failed or cancelled: what waited is dropped — it was pressed expecting the run to have
     * worked, and the person sees the error.
     */
    private _noIdentityRunEnded(actionId: string | undefined, how: string) {
        // only the runs a press waited for: a search, a part load, a streaming run ending says nothing about them
        if (actionId !== undefined && !this._noIdRuns.has(actionId)) return
        if (actionId === undefined) this._noIdRuns.clear()
        else this._noIdRuns.delete(actionId)
        if (how !== 'backend-succeeded-event') { this._dropWaiting(); return }
        if (this._noIdRuns.size) return
        // after the answer is applied (the state the next one sends is the one with the id)
        setTimeout(() => {
            if (this._noIdRuns.size) return
            if (this._noIdTimer) clearTimeout(this._noIdTimer)
            this._noIdTimer = undefined
            const view = viewKeyOf(this.component as ServerSideComponent | undefined) ?? ''
            // (one that no longer leaves from a record without identity, or isn't sent, lets the next one go)
            let notSent = false
            while (this._noIdQueue.length && !this._noIdRuns.size) {
                const q = this._noIdQueue.shift()!
                if (!this.isConnected || q.record !== this._record || q.view !== view) { q.cancel(); notSent = true }
                else if (!q.run()) notSent = true
            }
            // pressed on a screen that is gone (another view, another record, a form closed): not sent, and said so
            if (notSent && this.isConnected) this.notify(chromeText('pressNotSent'))
        })
    }

    /** The REST writes in flight (W-1), by their slot, with the control shown busy. */
    private _pendingRestWrites = new Map<string, Element | undefined>()

    /** Gives back a REST write's slot and un-dims its control; every one of them without a key. */
    private _releaseRestWrite(key?: string) {
        const keys = key !== undefined ? [key] : Array.from(this._pendingRestWrites.keys())
        keys.forEach(k => {
            pendingActions.end(k)
            this._changeGoes(k.slice(pendingKey(this.id, '').length))
            clearPending(this._pendingRestWrites.get(k))
            this._pendingRestWrites.delete(k)
        })
    }

    private _shortcutMatchesEvent(shortcut: string, e: KeyboardEvent): boolean {
        // WCAG 2.1.4: a one-character shortcut stays quiet once the user switched those off
        if (isCharacterKeyShortcut(shortcut) && !singleKeyShortcutsOn()) return false
        // and never takes a letter the person is writing in a field
        if (isCharacterKeyShortcut(shortcut) && isTypingTarget(document.activeElement)) return false
        return shortcutMatchesEvent(shortcut, e)
    }


    // Select a tab whose @Tab(shortcut=...) matches the keystroke. The shortcut travels in the
    // DOM as data-shortcut on each vaadin-tab, so this is a pure DOM lookup scoped to this
    // component's render root (nested mateu-components keep their own tabs in their own shadow root).
    private _collectShortcutTabs(): HTMLElement[] {
        const root = this.renderRoot
        if (!root) return []
        const tabs = Array.from(root.querySelectorAll('vaadin-tab[data-shortcut]')) as HTMLElement[]
        // Tabs rendered inside an overlay (drawer/dialog) live behind the overlay's own shadow root,
        // which querySelectorAll does not pierce — collect those too so tab shortcuts work when the
        // tab strip is inside a drawer or dialog opened by this component.
        root.querySelectorAll('mateu-drawer, mateu-dialog').forEach(overlay => {
            const sr = (overlay as HTMLElement).shadowRoot
            if (sr) tabs.push(...(Array.from(sr.querySelectorAll('vaadin-tab[data-shortcut]')) as HTMLElement[]))
        })
        return tabs
    }

    private _handleTabShortcut(e: KeyboardEvent): boolean {
        const tabEls = this._collectShortcutTabs()
        if (tabEls.length === 0) return false
        for (const tabEl of Array.from(tabEls)) {
            const shortcut = (tabEl as HTMLElement).dataset.shortcut
            if (!shortcut || !this._shortcutMatchesEvent(shortcut, e)) continue
            const tabsEl = tabEl.closest('vaadin-tabs') as any
            if (!tabsEl) continue
            const idx = Array.from(tabsEl.querySelectorAll('vaadin-tab')).indexOf(tabEl)
            if (idx < 0) continue
            e.preventDefault()
            tabsEl.selected = idx
            return true
        }
        return false
    }

    private _keydownListener = (e: KeyboardEvent) => {
        if (this._handleTabShortcut(e)) return

        const serverSideComponent = this.component as ServerSideComponent
        if (!serverSideComponent) return

        // actions declaradas directamente en el ServerSideComponent
        for (const action of (serverSideComponent.actions ?? [])) {
            const shortcut = action.shortcut || (action.runOnEnter ? 'enter' : null)
            if (!shortcut) continue
            if (this._shortcutMatchesEvent(shortcut, e)) {
                e.preventDefault()
                this.manageActionRequestedEvent(new CustomEvent('action-requested', {
                    detail: { actionId: action.id },
                    bubbles: true,
                    composed: true
                }))
                return
            }
        }
    }

    private readonly _selectionChangedListener = () => this.requestUpdate()

    connectedCallback() {
        super.connectedCallback();
        const signal = this.connection.signal
        this.addEventListener('backend-call-succeeded', this.handleBackendSucceeded, { signal })
        this.addEventListener('backend-call-failed', this.handleBackendFailed, { signal })
        this.addEventListener('backend-called-event', this._backendCalledListener, { signal })
        this.addEventListener('backend-succeeded-event', this._backendSettledListener, { signal })
        this.addEventListener('backend-failed-event', this._backendSettledListener, { signal })
        this.addEventListener('backend-cancelled-event', this._backendSettledListener, { signal })
        if (this._saveTurns.length) {
            const actions = [...new Set(this._saveTurns.map((t) => t.actionId))]
            queueMicrotask(() => actions.forEach((a) => this._saveNext(a)))
        }
        document.addEventListener('keydown', this._keydownListener, { signal })
        // a selection changes what the action tree enables (enabledWhen: selectionCount…)
        this.addEventListener(SELECTION_CHANGED_EVENT, this._selectionChangedListener, { signal })
        // attached again (moved in the page): its parts again, those loaded kept as they are
        if (this.component && !this._deferredParts && this._loadedWhenDetached !== undefined) {
            const keep = this._loadedWhenDetached
            this._loadedWhenDetached = undefined
            this._syncDeferredParts(true, keep)
        }
    }

    disconnectedCallback() {
        super.disconnectedCallback();
        this._autoSaveGated = []
        // (saves in flight are abandoned with the element — _releasePending below; the saves waiting behind them are
        // kept and go when the view is back, if still for their record and view)
        this._saveRuns.forEach((r) => clearTimeout(r.ceiling))
        this._saveRuns.clear()
        this._presses.clear()
        // (a refused AutoSave is kept, like what was loaded: put back on the page with the same binding, it runs
        // when its parts load again; another binding drops it — see _autoSaveRefused's `again`)
        // the listeners registered in connectedCallback go with this.connection (ConnectedElement)
        // A component torn down mid-request will never see its outcome event: release its slots
        // now, or the same action would stay blocked if the component is mounted again.
        this._releasePending()
        this._releaseRestWrite()
        // what waited for a run of a record without identity goes with the view
        this._noIdRuns.clear()
        this._dropWaiting()
        // the actions flows were waiting for: their view is gone, the flows end cancelled — after
        // the current task, so an answer that closes this component's own drawer is applied first
        // (it settles them `ok` and the cancel is then a no-op)
        const waiting = Array.from(this._flowWaits)
        if (waiting.length) setTimeout(() => waiting.forEach((cancel) => cancel()))
        if (this._validationToast !== undefined) dismissKeyedToast(VALIDATION_TOAST, this._validationToast)
        this._validationToast = undefined
        // the parts loaded stay loaded if the element is attached again (moved): same binding
        this._loadedWhenDetached = this._deferredParts?.loadedIds()
        this._deferredParts?.dispose()
        this._deferredParts = undefined
        this._partsSignature = ''
    }

    render() {
        return html`<div>
            <div>${this._render()}</div>
            ${this.data && this.data.errors && this.data.errors['_component'] &&  this.data.errors['_component'].length > 0?html`
                <div><ul>${this.data.errors['_component'].map((error: string) => html`<li>${error}</li>`)}</ul></div>
            `:nothing}</div>`
    }

    _render(): TemplateResult {
        if (this.component?.type == ComponentType.ClientSide) {
            const comp = this.component as ClientSideComponent
            if (comp.metadata?.type == ComponentMetadataType.Page) {
                return stamped(comp, renderPage(this, comp, this.baseUrl, this.state, this.data, this.appState, this.appData, true) as TemplateResult)
            }
            if (comp.metadata?.type == ComponentMetadataType.Crud) {
                return stamped(comp, renderCrud(this, comp, this.baseUrl, this.state, this.data, this.appState, this.appData, true) as TemplateResult)
            }
            return stamped(comp, componentRenderer.get()?.renderClientSideComponent(this, comp, this.baseUrl, this.state, this.data, this.appState, this.appData, false) as TemplateResult)
        }
        return html`
            <mateu-api-caller 
                    @value-changed="${this.valueChangedListener}"
                    @data-changed="${this.dataChangedListener}"
                    @input-readable="${this.inputReadableListener}"
                    @close-modal-requested="${this.closeModalRequestedListener}"
                    @filter-reset-requested="${this.resetFilters}"
                    @action-requested="${this.actionRequestedListener}">
            ${needsComposedHeading(this.component as never) && !embeddingChromeOf(this) && !insideIsland(this) ? html`<mateu-composed-heading></mateu-composed-heading>` : nothing}
            ${this.component?.children?.map(child => {
                if (child.type == ComponentType.ClientSide) {
                    const clientChild = child as ClientSideComponent
                    if (clientChild.metadata?.type == ComponentMetadataType.Page) {
                        return renderPage(this, clientChild, this.baseUrl, this.state, this.data, this.appState, this.appData, true)
                    }
                    if (clientChild.metadata?.type == ComponentMetadataType.Crud) {
                        return renderCrud(this, clientChild, this.baseUrl, this.state, this.data, this.appState, this.appData, true)
                    }
                }
                return renderComponent(this, child, this.baseUrl, this.state, this.data, this.appState, this.appData)
            })}
            </mateu-api-caller>
        `
    }

    static styles = [ISLAND_HOST_STYLE, MESSAGE_PAGE_STYLES, css`

        /* Sizing intent (coherence-plan #8), applied via the data-sizing attribute set from
           component.sizing. "fill" grows to take the space its parent (a flex column) leaves and
           scrolls internally rather than pushing the page — in a viewport-height flex chain this
           subtracts header/menu/searchbox automatically. "hug" sizes to content. A "fixed:<len>"
           intent sets flex-basis inline (see applySizing). */
        :host([data-sizing="fill"]) {
            flex: 1 1 auto;
            min-height: 0;
            align-self: stretch;
            overflow: auto;
        }
        :host([data-sizing="hug"]) {
            flex: 0 0 auto;
        }
        :host([data-sizing="fixed"]) {
            flex: 0 0 auto;
        }

        /* a page that writes its own title: where and how large every page's title is drawn */
        :host([data-own-heading]) {
            padding-block-start: var(--lumo-space-m, 1rem);
        }
        :host([data-own-heading]) h2 {
            font-size: var(--mateu-page-title-size, var(--lumo-font-size-xl, 1.375rem));
            font-weight: 600;
        }
        /* a title told by its id carries its text size inline; on a page whose content bleeds to the
           edges it keeps the page's gutter */
        :host([data-own-heading]) [data-page-title] {
            font-size: var(--mateu-page-title-size, var(--lumo-font-size-xl, 1.375rem)) !important;
            padding-inline: var(--mateu-edge-header-gutter, 0px);
        }

        ${unsafeCSS(badge.cssText)}
        
        vaadin-card.image-on-right::part(media) {
            grid-column: 3;
        }

        /* Reflective @Section forms render as frameless cards (no border/padding). Give them
           breathing room so nothing reads as cramped: 1.5rem between stacked sections, and 0.5rem
           between a section's title and its content. The section title h3 carries an inline
           margin:0, so we space the wrapping vertical-layout rather than fighting the inline style.
           The max(floor, token) keeps the section HEADINGS legible even under @Compact — which
           shrinks --lumo-space-* to ~0.18-0.45rem and would otherwise glue the 18px titles to their
           content; the field rows stay compact because their spacing is the raw (shrunk) token. */
        vaadin-vertical-layout:has(> vaadin-card.mateu-section) {
            gap: max(0.9rem, var(--lumo-space-l));
        }
        vaadin-card.mateu-section > vaadin-vertical-layout {
            gap: max(0.45rem, var(--lumo-space-s));
        }
        /* tabs after a form's fields are a block of their own, not one more row of it */
        /* these contain their paint or layout: a dialog, drawer or action panel opened by what is inside
           them was held (and cut) to their box instead of the window */
        vaadin-tabsheet::part(content), vaadin-scroller, vaadin-split-layout, vaadin-form-layout {
            contain: none;
        }
        /* a button (or a row of them) written under a form's fields in the content — YAML, a
           composed page — keeps the gap a form's own buttons keep, instead of touching the last field */
        vaadin-form-layout + vaadin-button,
        vaadin-form-layout + vaadin-horizontal-layout:has(> vaadin-button) {
            margin-top: max(0.9rem, var(--lumo-space-l, 1.5rem));
        }
        vaadin-form-layout + :is(vaadin-tabsheet, mateu-adaptive-tabs) {
            margin-top: max(0.45rem, var(--lumo-space-m));
        }

        /* Redwood's Section dash: a short rule under every section title, in the app's accent
           (@App(accentColor) → --mateu-accent) — where a custom Redwood theme puts its accent
           colour —, else the primary colour, as Redwood does when no accent is assigned. The
           title is the section's first item: the heading itself, or the row holding it and the
           section's toolbar. */
        vaadin-card.mateu-section > vaadin-vertical-layout > :is(h3, h4, h5, h6):first-child::after,
        vaadin-card.mateu-section > vaadin-vertical-layout > vaadin-horizontal-layout:first-child > :is(h3, h4, h5, h6):first-child::after {
            content: '';
            display: block;
            width: 2.25rem;
            height: 4px;
            margin-top: .5rem;
            border-radius: 2px;
            background: var(--mateu-section-dash-color, var(--mateu-accent, var(--lumo-primary-color, #1976d2)));
        }

        /* A pinned section (@Section(sticky=true)) must be OPAQUE — the section cards are frameless
           (transparent), so without a background the content scrolling underneath bleeds through the
           pinned band. Give it the base color + a small horizontal pad so the band isn't flush, a
           z-index above the in-flow content, and a hairline to mark where it ends. */
        vaadin-card.mateu-section--sticky {
            background: var(--lumo-base-color, #fff);
            --vaadin-card-background: var(--lumo-base-color, #fff);
            z-index: 2;
            padding-block: var(--lumo-space-xs);
            box-shadow: 0 1px 0 0 var(--lumo-contrast-10pct, rgba(0, 0, 0, 0.1));
        }
  `, fabStyles('.page-fab'), linkStyles]
}

declare global {
    interface HTMLElementTagNameMap {
        'mateu-component': MateuComponent
    }
}

/** Whether a view's data carries the route scope (`_routeParams`, RouteParamsData). */
const hasRouteScope = (data: unknown): boolean => {
    const params = (data as Record<string, unknown> | undefined)?.['_routeParams']
    return !!params && typeof params === 'object' && Object.keys(params).length > 0
}
