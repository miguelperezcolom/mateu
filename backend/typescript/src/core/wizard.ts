// Wizards: steps, progress, navigation (Java's Wizard orchestrator, the ports' map_wizard /
// handle_wizard).
import { aboutToRun } from "./stepUp.js";
import { proxyActions, refuseRestMarker } from "./declaredSources.js";
import { gridRows, readable, ROW_CLASS } from "./heldValues.js";
import { ensureEnabled } from "./actionEnablement.js";
import { client, meta, newId, stripUndefined, type ComponentDto, type Json } from "../dtos/build.js";
import { classMarker } from "../uidl/meta.js";
import { Message, UICommand } from "../uidl/messages.js";
import { Wizard, type Draftable } from "../uidl/wizard.js";
import { isNestedFormField } from "./mapper/mapper.js";
import type { Mapper } from "./mapper/mapper.js";
import { pageTypeOf } from "./mapper/pageType.js";
import { answerLookup, isLookupSearch, nestedLookupActions } from "./lookups.js";
import { ofNestedForm } from "./nestedState.js";
import { fieldActionsOf, hasMethod, pageBars, subtitleOf, withActionOptions } from "./mapper/view.js";
import { triggeredActionIds } from "./mapper/mapper.js";
import { recordTitle } from "./mapper/titles.js";
import { Button, Component } from "../uidl/components.js";
import { camelCase, humanize } from "./naming.js";
import { methodMarkers, methodsWith, viewFields, type FieldInfo } from "./reflection.js";
import { typeName } from "./registry.js";
import type { RunActionRq } from "./request.js";
import { merge, type Increment, type SyncHandler } from "./sync.js";
import { clientValidations, editable } from "./validation.js";
import { toWire } from "./values.js";

function completionMethod(cls: Function): [string, string, number | undefined] | undefined {
  const m = methodsWith(cls, "wizardCompletion")[0];
  if (!m) return undefined;
  const c = m.markers["wizardCompletion"] as { label: string; availableFromStep?: number };
  return [m.name, c.label, c.availableFromStep];
}

function draftable(wizard: Wizard): (Wizard & Draftable) | undefined {
  return typeof (wizard as unknown as Partial<Draftable>).saveDraft === "function" ? (wizard as Wizard & Draftable) : undefined;
}

/** The answer of "Save and close" (Java's WizardActionDispatcher.closingAnswer): the page is marked clean, then what
 *  closeDraft answered decides the rest. Only a route navigates. */
function closingAnswer(toast: Message, close: unknown): unknown[] {
  const answer: unknown[] = [close instanceof Message ? close : toast, UICommand.markAsClean()];
  if (close === undefined || close === null || close instanceof Message) answer.push(UICommand.navigateTo("/"));
  else if (typeof close === "string") answer.push(UICommand.navigateTo(close));
  else if (Array.isArray(close)) answer.push(...close);
  else answer.push(close);
  return answer;
}

function stepOf(f: FieldInfo): number {
  return f.marker<number>("step") ?? 1;
}

class Steps {
  readonly total: number;
  readonly completion: [string, string, number | undefined] | undefined;

  constructor(
    readonly cls: Function,
    readonly wizard: Wizard,
  ) {
    this.total = Math.max(1, ...viewFields(cls).map(stepOf));
    this.completion = completionMethod(cls);
  }

  lastRegular(): number {
    // (the only step of a wizard is no result: nothing was done before it)
    return this.completion && this.total > 1 ? this.total - 1 : this.total;
  }
  applies(step: number): boolean {
    if (step > this.lastRegular()) return true;
    return this.wizard.stepApplies(step) !== false;
  }
  applicable(): number[] {
    const out: number[] = [];
    for (let i = 1; i <= this.lastRegular(); i++) if (this.applies(i)) out.push(i);
    return out;
  }
  next(current: number): number | undefined {
    return this.applicable().find((i) => i > current);
  }
  previous(current: number): number | undefined {
    return [...this.applicable()].reverse().find((i) => i < current);
  }
  completing(): number {
    const a = this.applicable();
    return a.length ? a[a.length - 1]! : this.lastRegular();
  }
  offeredEarly(current: number): boolean {
    const from = this.completion?.[2];
    return this.completion !== undefined && from !== undefined && from <= current && current < this.completing();
  }
}

export function mapWizard(mapper: Mapper, cls: Function, wizard: Wizard, route: string, step: number): Json {
  const steps = new Steps(cls, wizard);
  const total = steps.total;
  const current = Math.min(Math.max(step, 1), total);
  const completion = steps.completion;
  const resultStep = completion !== undefined && current === total && total > 1;
  const stepFields = viewFields(cls).map((f) => [f, stepOf(f)] as const);
  const currentFields = stepFields.filter(([, s]) => s === current).map(([f]) => f);
  const fields = currentFields.map((f) => mapper.mapField(f, wizard, resultStep));
  const title = mapper.T(recordTitle(cls, wizard));
  const titleText = client(meta("Text", { text: title, container: "h2" }), { style: "margin: 0;" });
  const stepTitle = (i: number) => mapper.optT(wizard.stepTitle(i));
  const hasResult = completion !== undefined && total > 1;
  const shown: number[] = [];
  for (let i = 1; i <= (hasResult ? total - 1 : total); i++) if (steps.applies(i)) shown.push(i);
  const plainTotal = shown.length;
  const position = shown.includes(current) ? shown.indexOf(current) : shown.filter((i) => i < current).length;
  const resultTitle = hasResult ? (stepTitle(total) ?? `Step ${total}`) : undefined;
  const bullet = (i: number) => (resultStep || i < current ? "done" : i === current ? "current" : "upcoming");
  const style = classMarker<string>(cls, "wizardProgress") ?? "bar";
  let progress: ComponentDto;
  if (style === "steps") {
    progress = client(meta("ProgressSteps", { steps: shown.map((i) => ({ id: `step-${i}`, title: stepTitle(i) ?? `Step ${i}`, status: bullet(i) })), resultTitle }), {
      id: "fieldId",
      style: "width: 100%;",
    });
  } else {
    // Java's ProgressBar: the current step over the steps its text counts; "Step 1 of 3 · Guest" as
    // its text (on the result step, its title alone)
    const stepName = stepTitle(current);
    const where = mapper.T("Step {0} of {1}").replace("{0}", String(position + 1)).replace("{1}", String(plainTotal));
    progress = client(
      meta("ProgressBar", {
        value: resultStep ? plainTotal : position + 1,
        max: plainTotal,
        text: resultStep ? stepName : stepName?.trim() ? `${where} · ${stepName}` : where,
      }),
      { style: "width: 100%;" },
    );
  }
  const maxColumns = mapper.formColumns(cls, currentFields);
  const card = client(meta("Div"), {
    children: [mapper.sectionCard(null, fields, null, { labelsAside: mapper.labelsAside(cls, currentFields, maxColumns), maxColumns })],
    style: "width: 100%; margin-top: 1rem;",
  });
  const labels = classMarker<{ back?: string; next?: string }>(cls, "wizardLabels") ?? {};
  const back = steps.previous(current) !== undefined ? client(meta("Button", { label: mapper.T(labels.back || "Back"), actionId: "back", color: "normal" })) : undefined;
  let nxt: ComponentDto;
  if (completion && current === steps.completing()) {
    nxt = client(meta("Button", { label: mapper.T(completion[1]), actionId: camelCase(completion[0]), buttonStyle: "primary", color: "normal" }));
  } else {
    nxt = client(
      meta("Button", {
        label: steps.next(current) !== undefined ? mapper.T(labels.next || "Next") : "Finish",
        actionId: "next",
        buttonStyle: "primary",
        color: "normal",
      }),
    );
  }
  const extras: ComponentDto[] = [];
  if (!resultStep) {
    const skip = wizard.display().skip ?? "on";
    if (steps.next(current) !== undefined && wizard.stepSkippable(current) && skip !== "off") {
      extras.push(client(meta("Button", { label: mapper.T("Skip"), actionId: "skip", buttonStyle: "tertiary", disabled: skip === "disabled" || undefined }), { id: "skip" }));
    }
    if (draftable(wizard)) {
      for (const [actionId, label] of [["saveDraft", "Save"], ["saveAndClose", "Save and close"]] as const) {
        const toggle = wizard.display()[actionId] ?? "on";
        if (toggle !== "off") extras.push(client(meta("Button", { label: mapper.T(label), actionId, disabled: toggle === "disabled" || undefined }), { id: actionId }));
      }
    }
    if (steps.offeredEarly(current)) extras.push(client(meta("Button", { label: mapper.T(completion![1]), actionId: camelCase(completion![0]) })));
  }
  const bar = client(meta("HorizontalLayout", { justification: "END" }), {
    style: "margin-top: 1rem;",
    children: resultStep ? [] : [back, ...extras, nxt].filter((b): b is ComponentDto => b !== undefined),
  });
  // @wizardLayout: the step body — the current step alone (default), under a read-only recap of
  // the completed steps (accumulative) or as one accordion panel per step (Java's Wizard.component)
  const mode = classMarker<string>(cls, "wizardLayout") ?? "steps";
  let body: ComponentDto[] = [card];
  if (mode === "accordion") body = [accordionBody(mapper, cls, wizard, steps, stepFields, current, fields, stepTitle)];
  else if (mode === "accumulative") {
    const recap = previousAnswers(mapper, cls, wizard, steps, stepFields, current, stepTitle);
    if (recap) body = [recap, card];
  }
  let layout: ComponentDto;
  if (style === "rail") {
    const counter = client(meta("Text", { text: `${resultStep ? plainTotal : position + 1} | ${plainTotal}` }), {
      style: "font-size: 2rem; font-weight: 300; margin: 0 0 1rem; letter-spacing: .1em;",
    });
    const railSteps = client(meta("ProgressSteps", { steps: shown.map((i) => ({ id: `step-${i}`, title: `Step ${i}`, status: bullet(i) })), vertical: true, resultTitle }), { id: "fieldId" });
    const rail = client(meta("VerticalLayout"), {
      children: [counter, railSteps],
      style: "flex: 0 0 15rem; align-self: flex-start; position: sticky; top: 1rem; border-left: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.08)); padding-left: 1.5rem;",
    });
    const main = client(meta("VerticalLayout"), {
      children: [client(meta("VerticalLayout"), { children: [titleText, ...body, bar], style: "width: 100%" })],
      style: "flex: 1; min-width: 0;",
    });
    layout = client(meta("HorizontalLayout"), { children: [main, rail], style: "align-items: flex-start; gap: 2rem; width: 100%;" });
  } else {
    layout = client(meta("VerticalLayout"), { children: [titleText, progress, ...body, bar], style: "width: 100%" });
  }
  // the wizard's own page bars, as any page's (Java's withPageBars); its h2 already names it
  const bars = pageBars(mapper, cls, wizard);
  const header = stripUndefined({
    toolbar: bars.toolbar.length ? bars.toolbar : undefined,
    buttons: bars.buttons.length ? bars.buttons : undefined,
    banners: nonEmpty(mapper.banners(cls, wizard)),
    badges: nonEmpty(mapper.badges(cls, wizard)),
    kpis: nonEmpty(mapper.kpis(cls, wizard)),
    subtitle: mapper.optT(subtitleOf(cls, wizard)),
  });
  if (Object.keys(header).length) layout = client(meta("Page", header), { children: [layout] });
  const initial: Json = { __step: current };
  for (const [f] of stepFields) {
    if (!mapper.permitted(f)) continue;
    const value = (wizard as unknown as Json)[f.name];
    if (value instanceof Component) continue; // a button of the step is UI, not data
    const rowType = mapper.gridRowType(f);
    initial[f.name] = rowType ? gridRows(mapper, f, value) : isNestedFormField(f) && value ? ofNestedForm(mapper.formInitialData(value.constructor, value), value.constructor) : readable(mapper, f.type, value, (v) => toWire(f.type, v));
    if (rowType) initial[f.name + ROW_CLASS] = typeName(rowType);
  }
  const actions: Json[] = [];
  if (!resultStep) actions.push({ id: "next", validationRequired: true });
  if (completion && (current === steps.completing() || steps.offeredEarly(current))) {
    actions.push(withActionOptions({ id: camelCase(completion[0]), validationRequired: true }, methodsWith(cls, "wizardCompletion")[0]?.markers));
  }
  if (!resultStep) actions.push({ id: "skip", validationRequired: false });
  if (!resultStep && draftable(wizard)) actions.push({ id: "saveDraft", validationRequired: false }, { id: "saveAndClose", validationRequired: false });
  if (!resultStep) actions.push({ id: "back", validationRequired: false });
  actions.push(...nestedLookupActions(mapper, cls, wizard, currentFields), ...fieldActionsOf(mapper, cls, currentFields), ...proxyActions(cls, wizard));
  // what the class declares: its triggers (and what they run), its rules and its bars' buttons —
  // and the rules of the step on screen, whose fields are the wizard's
  const { triggers, emits } = mapper.eventsOf(cls);
  const advertise = (a: Json) => {
    if (actions.every((b) => b["id"] !== a["id"])) actions.push(a);
  };
  bars.actions.forEach(advertise);
  for (const id of [...triggeredActionIds(cls), ...stepButtonIds(mapper, wizard, currentFields)]) {
    if (hasMethod(wizard, id)) advertise({ id, validationRequired: false });
  }
  const rules = mapper.mapRules(cls, wizard, currentFields);
  refuseRestMarker(cls, "restListing", "a Listing");
  refuseRestMarker(cls, "restData", "a form view");
  return stripUndefined({
    type: "ServerSide",
    id: newId(),
    serverSideType: typeName(cls),
    route,
    children: [layout],
    style: "max-width:900px;margin: auto;",
    initialData: initial,
    actions,
    triggers,
    emitsName: emits,
    rules: rules.length ? rules : undefined,
    pageWidth: classMarker<string>(cls, "pageWidth"),
    pageType: pageTypeOf(cls),
    validations: clientValidations(mapper, cls, wizard, false, currentFields),
  });
}

function nonEmpty<T>(list: T[]): T[] | undefined {
  return list.length ? list : undefined;
}

/** The action ids of the fluent Buttons held by the step's fields. */
function stepButtonIds(mapper: Mapper, wizard: Wizard, fields: FieldInfo[]): string[] {
  const out: string[] = [];
  for (const f of fields) {
    if (!mapper.permitted(f)) continue;
    const value = (wizard as unknown as Json)[f.name];
    if (value instanceof Button && value.actionId) out.push(value.actionId);
  }
  return out;
}

/** What the application's code answered over the step: nothing or the wizard itself draws it again,
 *  a message shows over it, anything else is the answer (Java's WizardActionDispatcher). */
async function answerOver(handler: SyncHandler, rq: RunActionRq, wizard: Wizard, result: unknown, render: () => Increment): Promise<Increment> {
  if (result === undefined || result === null || result === wizard) return render();
  // Java answers a list [message, wizard] without naming the window again
  const again = () => ({ ...render(), commands: [] });
  if (result instanceof Message) return merge(again(), await handler.mapResult(result, rq));
  if (Array.isArray(result) && result.includes(wizard)) {
    const rest = result.filter((r) => r !== wizard);
    return rest.length ? merge(again(), await handler.mapResult(rest, rq)) : again();
  }
  return handler.mapResult(result, rq);
}

/** What beforeStepNavigate answered instead of moving: the wizard itself (alone or among others) is
 *  drawn again with its new state; anything else is the answer as it is, so a message leaves the
 *  screen as the user has it (Java's WizardActionDispatcher). */
async function vetoed(handler: SyncHandler, rq: RunActionRq, wizard: Wizard, veto: unknown, render: () => Increment): Promise<Increment> {
  if (veto === wizard || (Array.isArray(veto) && veto.includes(wizard))) return answerOver(handler, rq, wizard, veto, render);
  return handler.mapResult(veto, rq);
}

type StepFields = readonly (readonly [FieldInfo, number])[];

/** @wizardLayout("accordion"): one panel per step that applies (the result step included) — the
 *  current one open and editable, completed ones collapsed and read-only, upcoming ones disabled
 *  and empty so their blank fields do not pollute the state (Java's Wizard.accordionBody). */
function accordionBody(
  mapper: Mapper,
  cls: Function,
  wizard: Wizard,
  steps: Steps,
  stepFields: StepFields,
  current: number,
  currentFields: ComponentDto[],
  stepTitle: (i: number) => string | undefined,
): ComponentDto {
  const panels: ComponentDto[] = [];
  for (let i = 1; i <= steps.total; i++) {
    if (!steps.applies(i)) continue;
    const upcoming = i > current;
    const declared = stepFields.filter(([, s]) => s === i).map(([f]) => f);
    let form: ComponentDto[] = [];
    if (!upcoming) {
      const maxColumns = mapper.formColumns(cls, declared);
      const mapped = i === current ? currentFields : declared.map((f) => mapper.mapField(f, wizard, true));
      form = [mapper.sectionCard(null, mapped, null, { labelsAside: mapper.labelsAside(cls, declared, maxColumns), maxColumns })];
    }
    panels.push(
      client(meta("AccordionPanel", { label: stepTitle(i) ?? `Step ${i}`, active: i === current, disabled: upcoming }), {
        children: [client(meta("Div"), { children: form, style: "width: 100%;" })],
      }),
    );
  }
  return client(meta("AccordionLayout"), { children: panels, style: "width: 100%;" });
}

/** A recap value as Java's String.valueOf writes it: booleans lower case, enums by name, whole
 *  decimals with ".0"; undefined for no value. */
function answerText(f: FieldInfo, value: unknown): string | undefined {
  if (value === null || value === undefined) return undefined;
  if (typeof value === "boolean") return value ? "true" : "false";
  if (f.type.kind === "number" && typeof value === "number" && Number.isInteger(value)) return `${value}.0`;
  return String(toWire(f.type, value));
}

/** @wizardLayout("accumulative"): one compact card recapping every completed step that applies
 *  as "label: value" lines under the step's title — only the values filled in; undefined when
 *  there is nothing to recap yet (Java's Wizard.previousAnswersCard). */
function previousAnswers(
  mapper: Mapper,
  _cls: Function,
  wizard: Wizard,
  steps: Steps,
  stepFields: StepFields,
  current: number,
  stepTitle: (i: number) => string | undefined,
): ComponentDto | undefined {
  const lines: ComponentDto[] = [client(meta("Text", { text: mapper.T("Previous answers"), container: "h4" }), { style: "margin: 0 0 0.25rem 0;" })];
  let found = false;
  for (let i = 1; i < current; i++) {
    if (!steps.applies(i)) continue;
    const answers: [string, string][] = [];
    for (const [f, s] of stepFields) {
      // one the caller may not read was not among what they answered
      if (s !== i || !mapper.permitted(f)) continue;
      const text = answerText(f, (wizard as unknown as Json)[f.name]);
      if (text === undefined || !text.trim()) continue;
      answers.push([mapper.T(f.marker<string>("label") ?? humanize(f.name)), text]);
    }
    if (!answers.length) continue;
    found = true;
    lines.push(
      client(meta("Text", { text: stepTitle(i) ?? `Step ${i}`, container: "h5" }), {
        style: "margin: 0.5rem 0 0.15rem 0; color: var(--lumo-secondary-text-color); font-size: var(--lumo-font-size-s);",
      }),
    );
    for (const [label, text] of answers) {
      lines.push(
        client(meta("HorizontalLayout", { spacing: false }), {
          children: [
            client(meta("Text", { text: label + ":", container: "span" }), { style: "font-weight: 600; min-width: 8rem; color: var(--lumo-secondary-text-color);" }),
            client(meta("Text", { text, container: "span" })),
          ],
          style: "gap: 0.5rem; align-items: baseline;",
        }),
      );
    }
  }
  if (!found) return undefined;
  return client(meta("Card", { content: client(meta("VerticalLayout"), { children: lines, style: "gap: 0;" }) }), { style: "width: 100%;" });
}

export async function handleWizard(handler: SyncHandler, cls: Function, rq: RunActionRq): Promise<Increment> {
  const wizard = new (cls as new () => Wizard)();
  handler.bindState(wizard, rq.componentState ?? {});
  const raw = rq.componentState?.["__step"];
  let step = typeof raw === "number" ? Math.trunc(raw) : 1;
  const steps = new Steps(cls, wizard);
  const route = rq.consumedRoute || "_empty";
  const title = handler.mapper.T(recordTitle(cls, wizard));
  const render = (s: number) => handler.fragmentResponse(title, mapWizard(handler.mapper, cls, wizard, route, s), rq);
  const aid = rq.actionId ?? "";
  // a draftable wizard opened afresh (no position in the state yet) resumes on the step the user left
  const drafts = draftable(wizard);
  if (drafts?.resumeStep && !aid && rq.componentState?.["__step"] === undefined) {
    const resume = await drafts.resumeStep();
    if (typeof resume === "number" && Number.isInteger(resume) && resume >= 1 && resume <= steps.lastRegular() && steps.applies(resume)) step = resume;
  }
  if (isLookupSearch(aid)) return answerLookup(handler, rq, wizard, [], viewFields(cls).filter((f) => stepOf(f) === step));
  const completion = steps.completion;
  // A step is left forward only with its required fields filled in: the browser checks them first
  // (Next and the completion are validationRequired) and the server checks them again — it is
  // neither trusted nor the only client (Java's WizardActionDispatcher.requiredMissing).
  const requiredMissing = (): Increment | undefined => {
    const missing = viewFields(cls)
      .filter((f) => stepOf(f) === step && f.has("required") && !f.has("hidden") && handler.mapper.visible(f) && editable(handler.mapper, cls, f))
      .filter((f) => {
        const v = (wizard as unknown as Json)[f.name];
        return v === null || v === undefined || (typeof v === "string" && v.trim() === "") || (Array.isArray(v) && !v.length);
      })
      .map((f) => handler.mapper.T(f.marker<string>("label") ?? humanize(f.name)));
    return missing.length ? handler.error(`${handler.mapper.T("Fill in the required fields")}: ${missing.join(", ")}`) : undefined;
  };
  if (completion && aid === camelCase(completion[0])) {
    if (step !== steps.completing() && !steps.offeredEarly(step)) return handler.error("The wizard cannot complete from this step");
    const refused = requiredMissing();
    if (refused) return refused;
    const veto = wizard.beforeStepNavigate(step, steps.total);
    if (veto !== undefined && veto !== null) return vetoed(handler, rq, wizard, veto, () => render(step));
    const fn = (wizard as unknown as Record<string, (...a: unknown[]) => unknown>)[completion[0]]!;
    handler.ensureMayInvoke(methodMarkers(cls, completion[0]), aid);
    ensureEnabled(wizard, methodMarkers(cls, completion[0]), aid, rq);
    aboutToRun(cls, methodMarkers(cls, completion[0]), aid);
    const outcome = await fn.call(wizard, handler.actionRequest(rq));
    // Done: nothing, or a message that is no error or the wizard itself with nothing else to look at first (an
    // error, a dialog, a page). Commands and routes go along with it (Java's WizardActionDispatcher). Anything
    // else is the answer, and the wizard stays on its step.
    const said = outcome === undefined || outcome === null ? [] : Array.isArray(outcome) ? outcome : [outcome];
    const succeeded = (a: unknown) => a === wizard || (a instanceof Message && a.options.variant !== "error");
    if (said.length && !(said.some(succeeded) && said.every((a) => succeeded(a) || a instanceof UICommand || a instanceof URL))) return handler.mapResult(outcome, rq);
    let response = render(steps.total);
    const rest = said.filter((a) => a !== wizard);
    // something is said with it: the page did not change its name (Java's wire)
    if (rest.length) {
      response = { ...response, commands: ((response["commands"] ?? []) as Json[]).filter((c) => c["type"] !== "SetWindowTitle") };
      response = merge(response, await handler.mapResult(rest, rq));
    }
    return response;
  }
  if (completion && aid === "next" && step >= steps.completing()) return render(step);
  if (aid === "skip") {
    if (wizard.stepSkippable(step) && wizard.display().skip !== "disabled" && wizard.display().skip !== "off") {
      const target = steps.next(step);
      if (target !== undefined) {
        const veto = wizard.beforeStepNavigate(step, target);
        if (veto !== undefined && veto !== null) return vetoed(handler, rq, wizard, veto, () => render(step));
        wizard.onNext(step, target);
        step = target;
      }
    }
  } else if (aid === "saveDraft" || aid === "saveAndClose") {
    // not Draftable, or the button is off or disabled: the wizard just stays where it is
    if (drafts && (wizard.display()[aid] ?? "on") === "on") {
      aboutToRun(cls, methodMarkers(cls, "saveDraft"), aid, "saveDraft");
      const saved = await drafts.saveDraft();
      const toast = () => new Message(handler.mapper.T("Draft saved"));
      if (aid === "saveDraft") return handler.mapResult(saved ?? toast(), rq);
      return handler.mapResult(closingAnswer(saved instanceof Message ? saved : toast(), await drafts.closeDraft?.()), rq);
    }
  } else if (aid === "back") {
    const target = steps.previous(step);
    if (target !== undefined) {
      const veto = wizard.beforeStepNavigate(step, target);
      if (veto !== undefined && veto !== null) return vetoed(handler, rq, wizard, veto, () => render(step));
      step = target;
    }
  } else if (aid === "next" && requiredMissing()) {
    return requiredMissing()!;
  } else if (aid === "next" && steps.next(step) === undefined) {
    aboutToRun(cls, methodMarkers(cls, "complete"), aid, "complete");
    return handler.mapResult(await wizard.complete(), rq);
  } else if (aid === "next") {
    const target = steps.next(step)!;
    const veto = wizard.beforeStepNavigate(step, target);
    if (veto !== undefined && veto !== null) return vetoed(handler, rq, wizard, veto, () => render(step));
    wizard.onNext(step, target);
    step = target;
  } else if (aid === "goToStep") {
    const sid = rq.parameters?.["_stepId"];
    const target = typeof sid === "string" && sid.startsWith("step-") ? Number(sid.slice(5)) : NaN;
    if (Number.isInteger(target) && target >= 1 && target < step && steps.applies(target)) {
      const veto = wizard.beforeStepNavigate(step, target);
      if (veto !== undefined && veto !== null) return vetoed(handler, rq, wizard, veto, () => render(step));
      step = target;
    }
  }
  else if (aid && !WIZARD_ACTIONS.has(aid)) {
    // a @toolbar / @button method of the wizard, one a trigger names, or the one a fluent Button of
    // the step names: it runs on the step as the user left it
    const onStep = viewFields(cls).filter((f) => stepOf(f) === step);
    const fn = handler.resolveAction(cls, aid, () => new Set([...handler.advertisedIds(cls, wizard), ...stepButtonIds(handler.mapper, wizard, onStep)]));
    // an id nobody declared runs nothing: the step is drawn again
    if (!fn) return render(step);
    const name = Object.getOwnPropertyNames(cls.prototype).find((n) => camelCase(n) === aid) ?? aid;
    const markers = methodMarkers(cls, name) ?? {};
    handler.ensureMayInvoke(markers, aid);
    ensureEnabled(wizard, markers, aid, rq);
    aboutToRun(cls, markers, aid);
    return answerOver(handler, rq, wizard, await fn.call(wizard, handler.actionRequest(rq)), () => render(step));
  }
  return render(step);
}

const WIZARD_ACTIONS = new Set(["next", "back", "skip", "goToStep", "saveDraft", "saveAndClose"]);
